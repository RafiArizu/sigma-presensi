import crypto from 'node:crypto';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { eq, inArray } from 'drizzle-orm';
import * as privatePhotoStorage from '../adapters/privatePhotoStorage.js';
import { pool } from '../config/database.js';
import { db } from '../db/client.js';
import {
  attendancePhotosInSigmaPresensi as attendancePhotos,
  auditEventsInSigmaPresensi as auditEvents,
  pesertaInSigmaPresensi as peserta,
  placementsInSigmaPresensi as placements,
  usersInSigmaPresensi as users,
  verificationInSigmaPresensi as verification,
  workSessionsInSigmaPresensi as workSessions,
} from '../db/schema/schema.js';
import { findActiveShiftWithCoords } from '../models/PesertaPortalModel.js';
import { jakartaToday } from '../services/accountCredentials.js';
import {
  cleanupExpiredAttendancePhotos,
  computePhotoRetentionUntilIso,
  getPhotoRetentionDays,
} from '../services/PhotoRetention.service.js';
import { createStaffParticipant } from '../services/StaffParticipant.service.js';

function createValidJpegDataUrl(): string {
  const bytes = Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]),
    Buffer.alloc(300, 0x00),
    Buffer.from([0xff, 0xd9]),
  ]);
  return `data:image/jpeg;base64,${bytes.toString('base64')}`;
}

describe('Photo retention service & expired physical cleanup', () => {
  const createdParticipantIds: number[] = [];
  const createdPlacementIds: string[] = [];
  const savedKeys: string[] = [];
  const originalRetentionEnv = process.env.PHOTO_RETENTION_DAYS;

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalRetentionEnv === undefined) {
      delete process.env.PHOTO_RETENTION_DAYS;
    } else {
      process.env.PHOTO_RETENTION_DAYS = originalRetentionEnv;
    }
  });

  afterAll(async () => {
    for (const key of savedKeys) {
      await privatePhotoStorage.deletePrivatePhoto(key);
    }

    if (createdParticipantIds.length > 0) {
      await db.delete(attendancePhotos).where(inArray(attendancePhotos.userId, createdParticipantIds));
      await db.delete(verification).where(inArray(verification.userId, createdParticipantIds));
      await db.delete(workSessions).where(inArray(workSessions.participantUserId, createdParticipantIds));
    }
    if (createdPlacementIds.length > 0) {
      await db.delete(placements).where(inArray(placements.id, createdPlacementIds.map((id) => BigInt(id))));
    }
    if (createdParticipantIds.length > 0) {
      await db.delete(peserta).where(inArray(peserta.userId, createdParticipantIds));
      await db.delete(users).where(inArray(users.id, createdParticipantIds));
    }

    await db.delete(auditEvents).where(eq(auditEvents.authorityScope, 'system_retention'));
    await pool.end();
  });

  it('resolves PHOTO_RETENTION_DAYS with safe defaults and bounds', () => {
    delete process.env.PHOTO_RETENTION_DAYS;
    expect(getPhotoRetentionDays()).toBe(60);

    process.env.PHOTO_RETENTION_DAYS = '45';
    expect(getPhotoRetentionDays()).toBe(45);

    process.env.PHOTO_RETENTION_DAYS = '-5';
    expect(getPhotoRetentionDays()).toBe(60);

    process.env.PHOTO_RETENTION_DAYS = '99999';
    expect(getPhotoRetentionDays()).toBe(3650);

    process.env.PHOTO_RETENTION_DAYS = '7';
    const base = new Date('2026-12-01T00:00:00.000Z');
    expect(computePhotoRetentionUntilIso(base)).toBe('2026-12-08T00:00:00.000Z');
  });

  it('deletes only expired physical files and marks metadata deleted, while keeping active photos untouched', async () => {
    const activeShift = await findActiveShiftWithCoords();
    const staffRow = await pool.query<{ id: string }>(
      "SELECT id::text AS id FROM sigma_presensi.users WHERE role = 'staff_presensi' AND deleted_at IS NULL ORDER BY id LIMIT 1",
    );
    if (!activeShift || !staffRow.rows[0]) return;

    const today = jakartaToday();
    const created = await createStaffParticipant(staffRow.rows[0].id, {
      name: 'Retention Cleanup Test',
      email: `retention.test.${Date.now()}@example.com`,
      phone: '+6281233344499',
      institutionType: 'Sekolah',
      institutionName: 'SMK Retention Test',
      programType: 'PKL',
      startDate: today,
      endDate: today,
    });
    const participantUserId = Number(created!.participant_user_id);
    createdParticipantIds.push(participantUserId);
    createdPlacementIds.push(created!.placement_id);

    const [sessionRow] = await db
      .insert(workSessions)
      .values({
        shiftId: Number(activeShift.shift_id),
        participantUserId,
        policySnapshot: { shiftName: activeShift.nama_shift },
        locationId: Number(activeShift.location_id),
        workDate: '2099-02-01',
        startAtUtc: '2099-02-01T01:00:00.000Z',
        endAtUtc: '2099-02-01T10:00:00.000Z',
        timezone: 'Asia/Jakarta',
        status: 'completed',
      })
      .returning({ id: workSessions.id });

    const [verifExpired] = await db
      .insert(verification)
      .values({
        tokenHash: crypto.createHash('sha256').update(crypto.randomUUID()).digest('hex'),
        userId: participantUserId,
        workSessionId: sessionRow!.id,
        action: 'check_in',
        status: 'consumed',
        expiresAt: '2020-01-02T00:00:00.000Z',
      })
      .returning({ id: verification.id });

    const [verifActive] = await db
      .insert(verification)
      .values({
        tokenHash: crypto.createHash('sha256').update(crypto.randomUUID()).digest('hex'),
        userId: participantUserId,
        workSessionId: sessionRow!.id,
        action: 'check_out',
        status: 'consumed',
        expiresAt: '2099-02-02T00:00:00.000Z',
      })
      .returning({ id: verification.id });

    const expiredFile = await privatePhotoStorage.savePrivatePhoto({
      participantUserId,
      dataUrl: createValidJpegDataUrl(),
      monthPartition: '2020-01',
    });
    const activeFile = await privatePhotoStorage.savePrivatePhoto({
      participantUserId,
      dataUrl: createValidJpegDataUrl(),
      monthPartition: '2099-02',
    });
    savedKeys.push(expiredFile.storageKey, activeFile.storageKey);

    const [expiredPhotoRow] = await db
      .insert(attendancePhotos)
      .values({
        userId: participantUserId,
        verificationId: verifExpired!.id,
        privateStorageKey: expiredFile.storageKey,
        mimeType: expiredFile.mimeType,
        sizeBytes: expiredFile.sizeBytes,
        sha256: expiredFile.sha256,
        receivedAtServer: '2020-01-01T01:00:00.000Z',
        status: 'available',
        retentionUntil: '2020-01-31T01:00:00.000Z',
      })
      .returning({ id: attendancePhotos.id });

    const [activePhotoRow] = await db
      .insert(attendancePhotos)
      .values({
        userId: participantUserId,
        verificationId: verifActive!.id,
        privateStorageKey: activeFile.storageKey,
        mimeType: activeFile.mimeType,
        sizeBytes: activeFile.sizeBytes,
        sha256: activeFile.sha256,
        receivedAtServer: '2026-12-01T01:00:00.000Z',
        status: 'available',
        retentionUntil: '2099-12-31T01:00:00.000Z',
      })
      .returning({ id: attendancePhotos.id });

    const result = await cleanupExpiredAttendancePhotos(new Date('2026-12-09T09:00:00.000Z'));
    expect(result.deletedCount).toBeGreaterThanOrEqual(1);
    expect(result.failedCount).toBe(0);

    // Physical file deleted for expired, still readable for active.
    expect(await privatePhotoStorage.readPrivatePhoto(expiredFile.storageKey)).toBeNull();
    expect(await privatePhotoStorage.readPrivatePhoto(activeFile.storageKey)).not.toBeNull();

    const [expiredAfter] = await db
      .select({ status: attendancePhotos.status, deletedAt: attendancePhotos.deletedAt })
      .from(attendancePhotos)
      .where(eq(attendancePhotos.id, expiredPhotoRow!.id));
    expect(expiredAfter?.status).toBe('deleted');
    expect(expiredAfter?.deletedAt).not.toBeNull();

    const [activeAfter] = await db
      .select({ status: attendancePhotos.status, deletedAt: attendancePhotos.deletedAt })
      .from(attendancePhotos)
      .where(eq(attendancePhotos.id, activePhotoRow!.id));
    expect(activeAfter?.status).toBe('available');
    expect(activeAfter?.deletedAt).toBeNull();
  });
});
