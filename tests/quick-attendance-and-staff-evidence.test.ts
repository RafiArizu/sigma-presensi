import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, inArray } from 'drizzle-orm';
import { setFaceDetectorForTests } from '../adapters/faceDetector.js';
import { deletePrivatePhoto } from '../adapters/privatePhotoStorage.js';
import { pool } from '../config/database.js';
import { db } from '../db/client.js';
import {
  attendanceInSigmaPresensi as attendance,
  attendancePhotosInSigmaPresensi as attendancePhotos,
  attendanceRecordsInSigmaPresensi as attendanceRecords,
  idempotencyRecordsInSigmaPresensi as idempotencyRecords,
  pesertaInSigmaPresensi as peserta,
  placementsInSigmaPresensi as placements,
  usersInSigmaPresensi as users,
  verificationInSigmaPresensi as verification,
  workSessionsInSigmaPresensi as workSessions,
} from '../db/schema/schema.js';
import { showAttendancePhotoController } from '../controllers/staff/StaffDashboard.controller.js';
import { staffLeaveDocumentController } from '../controllers/staff/StaffLeave.controller.js';
import { findActiveShiftWithCoords } from '../models/PesertaPortalModel.js';
import { StaffDashboardModel } from '../models/StaffDashboardModel.js';
import { StaffLeaveModel } from '../models/StaffLeaveModel.js';
import { healthRouter } from '../routes/health.routes.js';
import { DEFAULT_ACCOUNT_PASSWORD, jakartaToday } from '../services/accountCredentials.js';
import { evaluateCheckInWindow } from '../services/AttendancePolicy.service.js';
import { issueQuickAttendanceChallenge, submitQuickAttendance } from '../services/QuickAttendance.service.js';
import { createStaffParticipant } from '../services/StaffParticipant.service.js';

function createValidJpegDataUrl(): string {
  const bytes = Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]),
    Buffer.alloc(300, 0x00),
    Buffer.from([0xff, 0xd9]),
  ]);
  return `data:image/jpeg;base64,${bytes.toString('base64')}`;
}

describe('Quick Attendance (FR-009) & Staff Evidence Access (FR-005/FR-012)', () => {
  it('registers staff evidence and quick attendance routes on healthRouter', () => {
    const routes = (healthRouter.stack ?? [])
      .map((layer: { route?: { path?: string; methods?: Record<string, boolean> } }) => ({
        path: layer.route?.path,
        methods: layer.route?.methods ? Object.keys(layer.route.methods) : [],
      }))
      .filter((item) => Boolean(item.path));

    expect(routes).toEqual(expect.arrayContaining([
      expect.objectContaining({ path: '/staff/attendance-photos/:photoId', methods: expect.arrayContaining(['get']) }),
      expect.objectContaining({ path: '/staff/leave-requests/:id/document', methods: expect.arrayContaining(['get']) }),
      expect.objectContaining({ path: '/auth/quick-attendance/challenge', methods: expect.arrayContaining(['post']) }),
      expect.objectContaining({ path: '/auth/quick-attendance/submit', methods: expect.arrayContaining(['post']) }),
    ]));
  });

  it('validates staff evidence controller params and rejects missing records cleanly', async () => {
    const runGet = async (
      handler: typeof showAttendancePhotoController,
      params: Record<string, string>,
    ) => {
      let statusCode = 200;
      let payload: unknown = null;
      await handler(
        { params, session: { userId: '1', role: 'staff_presensi' } } as never,
        {
          status(code: number) { statusCode = code; return this; },
          json(data: unknown) { payload = data; return this; },
          setHeader() { return this; },
          send() { return this; },
        } as never,
        () => {},
      );
      return { statusCode, payload };
    };

    expect((await runGet(showAttendancePhotoController, { photoId: 'abc' })).statusCode).toBe(400);
    expect((await runGet(showAttendancePhotoController, { photoId: '999999999' })).statusCode).toBe(404);
    expect((await runGet(staffLeaveDocumentController, { id: 'abc' })).statusCode).toBe(400);
    expect((await runGet(staffLeaveDocumentController, { id: '999999999' })).statusCode).toBe(404);
  });

  it('issues hashed one-time quick challenge, prevents replay/wrong-action, records quick_login, and exposes photo to staff', async () => {
    const activeShift = await findActiveShiftWithCoords();
    const staffRow = await pool.query<{ id: string }>(
      "SELECT id::text AS id FROM sigma_presensi.users WHERE role = 'staff_presensi' AND deleted_at IS NULL ORDER BY id LIMIT 1",
    );
    if (!activeShift || !activeShift.is_open_today || !staffRow.rows[0]) {
      return;
    }

    const today = jakartaToday();
    const checkInWindow = evaluateCheckInWindow({
      checkInAt: new Date(),
      workDate: today,
      checkInOpenTime: activeShift.check_in_open_time,
      startShift: activeShift.start_shift,
      endShift: activeShift.end_shift,
    });
    if (!checkInWindow.allowed) {
      return;
    }

    // Wrong credentials must always return generic INVALID_CREDENTIALS
    await expect(issueQuickAttendanceChallenge({
      identifier: 'tidak.ada.user@example.com',
      password: 'WrongPassword123!',
      action: 'check_in',
    })).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });

    let createdPlacementId: string | null = null;
    let createdUserId: number | null = null;
    let createdChallengeId: number | null = null;

    try {
      const uniqueEmail = `quick.att.${Date.now()}@example.com`;
      const created = await createStaffParticipant(staffRow.rows[0].id, {
        name: 'Quick Attendance Test',
        email: uniqueEmail,
        phone: '+6281233344499',
        institutionType: 'Sekolah',
        institutionName: 'SMK Quick Test',
        programType: 'PKL',
        startDate: today,
        endDate: today,
      });
      createdPlacementId = created!.placement_id;
      createdUserId = Number(created!.participant_user_id);

      const challenge = await issueQuickAttendanceChallenge({
        identifier: uniqueEmail,
        password: DEFAULT_ACCOUNT_PASSWORD,
        action: 'check_in',
      });
      expect(challenge.challengeToken.length).toBeGreaterThanOrEqual(32);
      expect(challenge.action).toBe('check_in');

      const expectedHash = crypto.createHash('sha256').update(challenge.challengeToken).digest('hex');
      const challengeRows = await db
        .select({ id: verification.id, tokenHash: verification.tokenHash, status: verification.status })
        .from(verification)
        .where(eq(verification.tokenHash, expectedHash))
        .limit(1);
      expect(challengeRows[0]?.status).toBe('issued');
      expect(challengeRows[0]?.tokenHash).not.toBe(challenge.challengeToken);
      createdChallengeId = challengeRows[0]?.id ?? null;

      // Action mismatch must be rejected without consuming the token
      await expect(submitQuickAttendance({
        challengeToken: challenge.challengeToken,
        action: 'check_out',
        photoDataUrl: createValidJpegDataUrl(),
        latitude: Number(activeShift.location_latitude),
        longitude: Number(activeShift.location_longitude),
        accuracyMeters: 15,
      })).rejects.toMatchObject({ code: 'CHALLENGE_ACTION_MISMATCH' });

      const photoUrl = createValidJpegDataUrl();
      const idempotencyKey = `quick-idem-${Date.now()}`;
      const first = await submitQuickAttendance({
        challengeToken: challenge.challengeToken,
        action: 'check_in',
        photoDataUrl: photoUrl,
        capturedAt: new Date().toISOString(),
        latitude: Number(activeShift.location_latitude),
        longitude: Number(activeShift.location_longitude),
        accuracyMeters: 15,
        lateReason: 'Uji presensi cepat dari halaman login',
        idempotencyKey,
      });
      expect(first.status).toBe('in_progress');
      expect(first.photo_id).toMatch(/^\d+$/);

      // Verify attendance event source is quick_login
      const eventRows = await db
        .select({ source: attendance.source })
        .from(attendance)
        .where(eq(attendance.verificationId, createdChallengeId!))
        .limit(1);
      expect(eventRows[0]?.source).toBe('quick_login');

      // Idempotent retry with same token, key, and payload returns cached result
      const replayed = await submitQuickAttendance({
        challengeToken: challenge.challengeToken,
        action: 'check_in',
        photoDataUrl: photoUrl,
        capturedAt: new Date().toISOString(),
        latitude: Number(activeShift.location_latitude),
        longitude: Number(activeShift.location_longitude),
        accuracyMeters: 15,
        lateReason: 'Uji presensi cepat dari halaman login',
        idempotencyKey,
      });
      expect(replayed.replayed).toBe(true);
      expect(replayed.photo_id).toBe(first.photo_id);

      // Replay with new key must be rejected (anti-replay)
      await expect(submitQuickAttendance({
        challengeToken: challenge.challengeToken,
        action: 'check_in',
        photoDataUrl: photoUrl,
        latitude: Number(activeShift.location_latitude),
        longitude: Number(activeShift.location_longitude),
        accuracyMeters: 15,
        idempotencyKey: `quick-replay-${Date.now()}`,
      })).rejects.toMatchObject({ code: 'CHALLENGE_ALREADY_USED' });

      // Staff can resolve the uploaded private attendance photo and leave model exposes has_document
      const staffPhoto = await StaffDashboardModel.findManagedAttendancePhoto(Number(first.photo_id));
      expect(staffPhoto).not.toBeNull();
      expect(staffPhoto?.id).toBe(first.photo_id);

      const leaveList = await StaffLeaveModel.listAll();
      if (leaveList[0]) {
        expect(typeof leaveList[0].has_document).toBe('boolean');
      }
    } finally {
      if (createdUserId) {
        const photoRows = await db
          .select({ privateStorageKey: attendancePhotos.privateStorageKey })
          .from(attendancePhotos)
          .where(eq(attendancePhotos.userId, createdUserId));
        for (const photo of photoRows) {
          await deletePrivatePhoto(photo.privateStorageKey);
        }

        const sessionRows = await db
          .select({ id: workSessions.id })
          .from(workSessions)
          .where(eq(workSessions.participantUserId, createdUserId));
        const sessionIds = sessionRows.map((row) => row.id);
        if (sessionIds.length > 0) {
          const recordRows = await db
            .select({ id: attendanceRecords.id })
            .from(attendanceRecords)
            .where(inArray(attendanceRecords.workSessionId, sessionIds));
          const recordIds = recordRows.map((row) => row.id);
          if (recordIds.length > 0) {
            await db.delete(attendance).where(inArray(attendance.attendanceRecordId, recordIds));
          }
          if (createdChallengeId) {
            await db.delete(idempotencyRecords).where(eq(idempotencyRecords.authorityScope, `quick:${createdChallengeId}`));
          }
          await db.delete(attendancePhotos).where(eq(attendancePhotos.userId, createdUserId));
          await db.delete(verification).where(eq(verification.userId, createdUserId));
          await db.delete(attendanceRecords).where(inArray(attendanceRecords.workSessionId, sessionIds));
          await db.delete(workSessions).where(inArray(workSessions.id, sessionIds));
        }
      }
      if (createdPlacementId) {
        await db.delete(placements).where(eq(placements.id, BigInt(createdPlacementId)));
      }
      if (createdUserId) {
        await db.delete(peserta).where(eq(peserta.userId, createdUserId));
        await db.delete(users).where(and(eq(users.id, createdUserId)));
      }
    }
  });
});

beforeAll(() => {
  setFaceDetectorForTests(async () => ({
    detected: true,
    faceCount: 1,
    confidence: 0.95,
    faceWidthRatio: 0.35,
    faceHeightRatio: 0.42,
    reason: 'FACE_VERIFIED',
    durationMs: 5,
    model: 'test-mock',
  }));
});

afterAll(async () => {
  setFaceDetectorForTests(null);
  await pool.end();
});
