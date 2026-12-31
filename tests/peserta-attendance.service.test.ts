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
import { findActiveShiftWithCoords } from '../models/PesertaPortalModel.js';
import { jakartaToday } from '../services/accountCredentials.js';
import { evaluateCheckInWindow } from '../services/AttendancePolicy.service.js';
import { submitParticipantAttendance } from '../services/PesertaAttendance.service.js';
import { createStaffParticipant } from '../services/StaffParticipant.service.js';

function createValidJpegDataUrl(): string {
  const bytes = Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]),
    Buffer.alloc(300, 0x00),
    Buffer.from([0xff, 0xd9]),
  ]);
  return `data:image/jpeg;base64,${bytes.toString('base64')}`;
}

describe('Peserta attendance submission & idempotency storage', () => {
  it('stores long check-in payloads in idempotency_records and replays identically', async () => {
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

    let createdPlacementId: string | null = null;
    let createdUserId: number | null = null;

    try {
      const created = await createStaffParticipant(staffRow.rows[0].id, {
        name: 'Checkin Idempotency Test',
        email: `checkin.idem.${Date.now()}@example.com`,
        phone: '+6281233344488',
        institutionType: 'Sekolah',
        institutionName: 'SMK Idem Test',
        programType: 'PKL',
        startDate: today,
        endDate: today,
      });
      createdPlacementId = created!.placement_id;
      createdUserId = Number(created!.participant_user_id);

      const longReason = 'Terlambat karena kemacetan panjang di jalan raya menuju lokasi prakerin hari ini.';
      const key = `test-idem-${Date.now()}`;
      const payload = {
        participantUserId: createdUserId,
        action: 'check_in' as const,
        photoDataUrl: createValidJpegDataUrl(),
        capturedAt: new Date().toISOString(),
        latitude: Number(activeShift.location_latitude),
        longitude: Number(activeShift.location_longitude),
        accuracyMeters: 15,
        lateReason: longReason,
        idempotencyKey: key,
      };

      const first = await submitParticipantAttendance(payload);
      expect(first.status).toBe('in_progress');
      expect(first.replayed).toBeUndefined();

      const replay = await submitParticipantAttendance(payload);
      expect(replay.replayed).toBe(true);
      expect(replay.photo_id).toBe(first.photo_id);
      expect(replay.late_reason).toBe(first.late_reason);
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
          await db.delete(idempotencyRecords).where(
            and(eq(idempotencyRecords.authorityScope, `peserta:${createdUserId}:check_in`)),
          );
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
        await db.delete(users).where(eq(users.id, createdUserId));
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
