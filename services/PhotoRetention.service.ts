import crypto from 'node:crypto';
import { and, asc, eq, isNull, lte, ne } from 'drizzle-orm';
import { removePrivatePhotoFile } from '../adapters/privatePhotoStorage.js';
import { db } from '../db/client.js';
import {
  attendancePhotosInSigmaPresensi as attendancePhotos,
  auditEventsInSigmaPresensi as auditEvents,
} from '../db/schema/schema.js';

const DEFAULT_PHOTO_RETENTION_DAYS = 60;
const MIN_PHOTO_RETENTION_DAYS = 1;
const MAX_PHOTO_RETENTION_DAYS = 3650;
const DEFAULT_CLEANUP_BATCH_SIZE = 200;

export type CleanupExpiredAttendancePhotosResult = {
  checkedCount: number;
  deletedCount: number;
  missingFileCount: number;
  failedCount: number;
};

/** Resolves photo retention duration in days from environment with safe bounds. */
export function getPhotoRetentionDays(): number {
  const raw = Number(process.env.PHOTO_RETENTION_DAYS ?? DEFAULT_PHOTO_RETENTION_DAYS);
  if (!Number.isFinite(raw) || raw < MIN_PHOTO_RETENTION_DAYS) {
    return DEFAULT_PHOTO_RETENTION_DAYS;
  }
  return Math.min(MAX_PHOTO_RETENTION_DAYS, Math.floor(raw));
}

/** Computes the ISO-8601 expiration timestamp for a newly stored attendance photo. */
export function computePhotoRetentionUntilIso(baseDate: Date = new Date()): string {
  const retentionDays = getPhotoRetentionDays();
  return new Date(baseDate.getTime() + retentionDays * 24 * 60 * 60 * 1000).toISOString();
}

/**
 * Deletes expired attendance photo files from private storage and marks metadata rows as deleted.
 * Database rows are only marked deleted if the physical file is deleted or already absent on disk.
 */
export async function cleanupExpiredAttendancePhotos(
  now: Date = new Date(),
  batchSize = DEFAULT_CLEANUP_BATCH_SIZE,
): Promise<CleanupExpiredAttendancePhotosResult> {
  const safeLimit = Math.max(1, Math.min(1000, Math.floor(batchSize)));
  const nowIso = now.toISOString();

  const candidates = await db
    .select({
      id: attendancePhotos.id,
      privateStorageKey: attendancePhotos.privateStorageKey,
    })
    .from(attendancePhotos)
    .where(and(
      ne(attendancePhotos.status, 'deleted'),
      isNull(attendancePhotos.deletedAt),
      lte(attendancePhotos.retentionUntil, nowIso),
    ))
    .orderBy(asc(attendancePhotos.retentionUntil), asc(attendancePhotos.id))
    .limit(safeLimit);

  if (candidates.length === 0) {
    return { checkedCount: 0, deletedCount: 0, missingFileCount: 0, failedCount: 0 };
  }

  let deletedCount = 0;
  let missingFileCount = 0;
  let failedCount = 0;

  for (const row of candidates) {
    const removalResult = await removePrivatePhotoFile(row.privateStorageKey);
    if (removalResult === 'error') {
      failedCount += 1;
      continue;
    }

    const updated = await db
      .update(attendancePhotos)
      .set({
        status: 'deleted',
        deletedAt: nowIso,
      })
      .where(and(
        eq(attendancePhotos.id, row.id),
        ne(attendancePhotos.status, 'deleted'),
        isNull(attendancePhotos.deletedAt),
      ))
      .returning({ id: attendancePhotos.id });

    if (updated[0]) {
      deletedCount += 1;
      if (removalResult === 'missing') {
        missingFileCount += 1;
      }
    }
  }

  if (deletedCount > 0 || failedCount > 0) {
    try {
      await db.insert(auditEvents).values({
        actorUserId: null,
        authorityScope: 'system_retention',
        action: 'attendance_photos_retention_cleaned',
        entityType: 'attendance_photos',
        entityId: null,
        requestId: crypto.randomUUID(),
        safeChanges: {
          checkedCount: candidates.length,
          deletedCount,
          missingFileCount,
          failedCount,
          cutoffIso: nowIso,
        },
      });
    } catch {
      // Do not fail cleanup cycle if audit insertion fails transiently.
    }
  }

  return {
    checkedCount: candidates.length,
    deletedCount,
    missingFileCount,
    failedCount,
  };
}
