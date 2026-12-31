import crypto from 'node:crypto';
import { and, eq, gte, isNull, lte, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import {
  absenseRequestInSigmaPresensi as absenceRequests,
  attendanceInSigmaPresensi as attendance,
  attendancePhotosInSigmaPresensi as attendancePhotos,
  attendanceRecordsInSigmaPresensi as attendanceRecords,
  locationInSigmaPresensi as locations,
  pesertaInSigmaPresensi as peserta,
  placementsInSigmaPresensi as placements,
  shiftsInSigmaPresensi as shifts,
  usersInSigmaPresensi as users,
  verificationInSigmaPresensi as verification,
  workSessionsInSigmaPresensi as workSessions,
} from '../db/schema/schema.js';
import { logActivity, type ActivityLogInput } from '../adapters/activityLogger.js';
import { verifyAttendanceFacePhoto, type FaceDetectionResult } from '../adapters/faceDetector.js';
import { deletePrivatePhoto, parseValidatedPhotoDataUrl, savePrivatePhoto } from '../adapters/privatePhotoStorage.js';
import { StaffScheduleModel } from '../models/StaffScheduleModel.js';
import { jakartaToday } from './accountCredentials.js';
import { computePhotoRetentionUntilIso } from './PhotoRetention.service.js';
import {
  calculateDistanceMeters,
  evaluateLateCheckoutEligibility,
  evaluateVerificationLocation,
  shiftIsoDate,
} from './AttendancePolicy.service.js';

export type MissedCheckoutCandidate = {
  work_date: string;
  check_in_at: string;
  is_late: boolean;
  late_minutes: number;
  late_seconds: number;
  late_reason: string | null;
  allow_checkout_outside_radius: boolean;
  location: {
    id: string;
    alamat: string;
    latitude: string;
    longitude: string;
    radius_meters: number;
  };
};

export type SubmitMissedCheckoutInput = {
  participantUserId: number;
  workDate?: string;
  photoDataUrl?: string;
  capturedAt?: string;
  latitude?: number | null;
  longitude?: number | null;
  accuracyMeters?: number;
  actorUserId?: number;
  authorityScope?: 'peserta' | 'staff_presensi';
  checkoutOutsideRadiusOverride?: boolean;
  now?: Date;
};

const MAX_ACCEPTABLE_ACCURACY_METERS = 2000;

function addDaysIso(date: Date, days: number): string {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000).toISOString();
}

async function findActiveParticipant(participantUserId: number) {
  const rows = await db
    .select({ userId: peserta.userId })
    .from(peserta)
    .innerJoin(users, eq(users.id, peserta.userId))
    .innerJoin(placements, eq(placements.participantUserId, peserta.userId))
    .where(and(
      eq(peserta.userId, participantUserId),
      eq(users.role, 'peserta'),
      eq(users.status, 'active'),
      isNull(users.deletedAt),
      isNull(peserta.deletedAt),
      isNull(placements.deletedAt),
      eq(placements.status, 'Aktif'),
    ))
    .limit(1);

  return rows[0] ?? null;
}

async function loadCurrentSsotLocationAndPolicy() {
  const activeShift = await StaffScheduleModel.findActiveShift();
  if (!activeShift) return null;

  const locRows = await db
    .select({
      id: locations.id,
      alamat: locations.alamat,
      latitude: locations.latitude,
      longitude: locations.longitude,
      radiusMeters: locations.radiusMeters,
    })
    .from(locations)
    .where(and(eq(locations.id, Number(activeShift.location_id)), isNull(locations.deletedAt)))
    .limit(1);

  if (!locRows[0]) return null;
  return {
    allowCheckoutOutsideRadius: activeShift.allow_checkout_outside_radius,
    locationId: String(locRows[0].id),
    alamat: locRows[0].alamat,
    latitude: locRows[0].latitude,
    longitude: locRows[0].longitude,
    radiusMeters: Number(locRows[0].radiusMeters),
  };
}

export async function getParticipantEligibleMissedCheckout(
  participantUserId: number,
  now: Date = new Date(),
): Promise<MissedCheckoutCandidate | null> {
  const activeParticipant = await findActiveParticipant(participantUserId);
  if (!activeParticipant) return null;

  const today = jakartaToday(now);
  const yesterday = shiftIsoDate(today, -1);

  const [ssotPolicy, sessionRows, approvedLeaveRows] = await Promise.all([
    loadCurrentSsotLocationAndPolicy(),
    db
      .select({
        workDate: workSessions.workDate,
        recordStatus: attendanceRecords.status,
        isLate: attendanceRecords.isLate,
        lateMinutes: attendanceRecords.lateMinutes,
        lateSeconds: attendanceRecords.lateSeconds,
        lateReason: attendanceRecords.lateReason,
        policySnapshot: workSessions.policySnapshot,
        allowCheckoutOutsideRadius: shifts.allowCheckoutOutsideRadius,
        locationId: locations.id,
        alamat: locations.alamat,
        latitude: locations.latitude,
        longitude: locations.longitude,
        radiusMeters: locations.radiusMeters,
        checkInAt: sql<string | null>`COALESCE(max(${attendance.occurredAtServer}) filter (where ${attendance.type} = 'check_in'), ${attendanceRecords.effectiveCheckInAt})`,
        checkOutAt: sql<string | null>`COALESCE(max(${attendance.occurredAtServer}) filter (where ${attendance.type} = 'check_out'), ${attendanceRecords.effectiveCheckOutAt})`,
      })
      .from(workSessions)
      .innerJoin(attendanceRecords, eq(attendanceRecords.workSessionId, workSessions.id))
      .leftJoin(shifts, eq(shifts.id, workSessions.shiftId))
      .leftJoin(locations, eq(locations.id, workSessions.locationId))
      .leftJoin(attendance, eq(attendance.attendanceRecordId, attendanceRecords.id))
      .where(and(eq(workSessions.participantUserId, participantUserId), eq(workSessions.workDate, yesterday)))
      .groupBy(
        workSessions.id,
        attendanceRecords.id,
        shifts.id,
        locations.id,
      )
      .limit(1),
    db
      .select({ id: absenceRequests.id })
      .from(absenceRequests)
      .where(and(
        eq(absenceRequests.participantUserId, participantUserId),
        eq(absenceRequests.status, 'approved'),
        lte(absenceRequests.startDate, yesterday),
        gte(absenceRequests.endDate, yesterday),
      ))
      .limit(1),
  ]);

  if (approvedLeaveRows[0]) return null;
  const row = sessionRows[0];
  if (!row) return null;

  const eligibility = evaluateLateCheckoutEligibility({
    workDate: row.workDate,
    today,
    hasCheckIn: Boolean(row.checkInAt),
    hasCheckOut: Boolean(row.checkOutAt),
    recordStatus: row.recordStatus,
  });
  if (!eligibility.eligible || !row.checkInAt) return null;

  const snapshot = typeof row.policySnapshot === 'object' && row.policySnapshot !== null
    ? (row.policySnapshot as Record<string, unknown>)
    : null;
  const fallbackAllowOutside = row.allowCheckoutOutsideRadius ?? (typeof snapshot?.allow_checkout_outside_radius === 'boolean' ? snapshot.allow_checkout_outside_radius : true);

  return {
    work_date: row.workDate,
    check_in_at: row.checkInAt,
    is_late: Boolean(row.isLate),
    late_minutes: Number(row.lateMinutes ?? 0),
    late_seconds: Number(row.lateSeconds ?? 0),
    late_reason: row.lateReason ?? null,
    allow_checkout_outside_radius: ssotPolicy ? ssotPolicy.allowCheckoutOutsideRadius : Boolean(fallbackAllowOutside),
    location: {
      id: ssotPolicy?.locationId ?? (row.locationId !== null ? String(row.locationId) : '0'),
      alamat: ssotPolicy?.alamat ?? row.alamat ?? 'Lokasi Kantor',
      latitude: ssotPolicy?.latitude ?? row.latitude ?? '0',
      longitude: ssotPolicy?.longitude ?? row.longitude ?? '0',
      radius_meters: ssotPolicy?.radiusMeters ?? Number(row.radiusMeters ?? snapshot?.radius_meters ?? 100),
    },
  };
}

/**
 * Records H+1 missed check-out strictly when workDate is yesterday (today === workDate + 1)
 * and participant checked in on workDate without checking out.
 */
export async function submitParticipantMissedCheckout(input: SubmitMissedCheckoutInput) {
  const activeParticipant = await findActiveParticipant(input.participantUserId);
  if (!activeParticipant) {
    return null;
  }

  const now = input.now ?? new Date();
  const today = jakartaToday(now);
  const targetWorkDate = input.workDate ?? shiftIsoDate(today, -1);
  const authorityScope = input.authorityScope ?? 'peserta';
  const actorUserId = input.actorUserId ?? input.participantUserId;

  if (authorityScope === 'peserta' && (!input.photoDataUrl || !input.photoDataUrl.trim())) {
    throw Object.assign(new Error('PHOTO_REQUIRED'), {
      code: 'PHOTO_REQUIRED',
      message: 'Foto bukti wajib diambil melalui kamera untuk presensi pulang susulan.',
    });
  }

  if (
    input.accuracyMeters !== undefined
    && (!Number.isFinite(input.accuracyMeters) || input.accuracyMeters < 0 || input.accuracyMeters > MAX_ACCEPTABLE_ACCURACY_METERS)
  ) {
    throw Object.assign(new Error('LOCATION_ACCURACY_UNACCEPTABLE'), {
      code: 'LOCATION_ACCURACY_UNACCEPTABLE',
      message: `Akurasi lokasi perangkat terlalu rendah (${Math.round(input.accuracyMeters)} m). Aktifkan GPS presisi tinggi dan coba lagi.`,
    });
  }

  const validatedPhoto = input.photoDataUrl ? parseValidatedPhotoDataUrl(input.photoDataUrl) : null;
  const ssotPolicy = await loadCurrentSsotLocationAndPolicy();

  if (authorityScope === 'peserta' && input.checkoutOutsideRadiusOverride === undefined && ssotPolicy) {
    const hasCoords =
      typeof input.latitude === 'number'
      && Number.isFinite(input.latitude)
      && typeof input.longitude === 'number'
      && Number.isFinite(input.longitude);
    const preDistance = hasCoords
      ? calculateDistanceMeters(
          { latitude: Number(ssotPolicy.latitude), longitude: Number(ssotPolicy.longitude) },
          { latitude: input.latitude!, longitude: input.longitude! },
        )
      : null;
    const preLocEval = evaluateVerificationLocation({
      action: 'check_out',
      distanceMeters: preDistance,
      radiusMeters: ssotPolicy.radiusMeters,
      allowCheckoutOutsideRadius: ssotPolicy.allowCheckoutOutsideRadius,
    });
    if (!preLocEval.allowed) {
      throw Object.assign(new Error(preLocEval.code), { code: preLocEval.code, message: preLocEval.message });
    }
  }

  let faceDetection: FaceDetectionResult | null = null;
  if (authorityScope === 'peserta' && validatedPhoto) {
    faceDetection = await verifyAttendanceFacePhoto({
      buffer: validatedPhoto.buffer,
      participantUserId: input.participantUserId,
      action: 'missed_checkout',
      source: 'web',
      workDate: targetWorkDate,
    });
  }

  const storedPhoto = input.photoDataUrl
    ? await savePrivatePhoto({
        participantUserId: input.participantUserId,
        dataUrl: input.photoDataUrl,
        monthPartition: targetWorkDate.slice(0, 7),
      })
    : null;

  try {
    let pendingAudit: ActivityLogInput | null = null;
    const committed = await db.transaction(async (tx) => {
      const sessionRows = await tx
        .select({
          sessionId: workSessions.id,
          recordId: attendanceRecords.id,
          workDate: workSessions.workDate,
          policySnapshot: workSessions.policySnapshot,
          recordStatus: attendanceRecords.status,
          allowCheckoutOutsideRadius: shifts.allowCheckoutOutsideRadius,
          locLat: locations.latitude,
          locLng: locations.longitude,
          radiusMeters: locations.radiusMeters,
          checkInAt: sql<string | null>`COALESCE(max(${attendance.occurredAtServer}) filter (where ${attendance.type} = 'check_in'), ${attendanceRecords.effectiveCheckInAt})`,
          checkOutAt: sql<string | null>`COALESCE(max(${attendance.occurredAtServer}) filter (where ${attendance.type} = 'check_out'), ${attendanceRecords.effectiveCheckOutAt})`,
        })
        .from(workSessions)
        .innerJoin(attendanceRecords, eq(attendanceRecords.workSessionId, workSessions.id))
        .leftJoin(shifts, eq(shifts.id, workSessions.shiftId))
        .leftJoin(locations, eq(locations.id, workSessions.locationId))
        .leftJoin(attendance, eq(attendance.attendanceRecordId, attendanceRecords.id))
        .where(and(
          eq(workSessions.participantUserId, input.participantUserId),
          eq(workSessions.workDate, targetWorkDate),
        ))
        .groupBy(
          workSessions.id,
          attendanceRecords.id,
          shifts.id,
          locations.id,
        )
        .limit(1);

      const target = sessionRows[0];
      if (!target) {
        throw Object.assign(new Error('CHECKIN_REQUIRED'), { code: 'CHECKIN_REQUIRED' });
      }

      const approvedLeave = await tx
        .select({ id: absenceRequests.id })
        .from(absenceRequests)
        .where(and(
          eq(absenceRequests.participantUserId, input.participantUserId),
          eq(absenceRequests.status, 'approved'),
          lte(absenceRequests.startDate, targetWorkDate),
          gte(absenceRequests.endDate, targetWorkDate),
        ))
        .limit(1);

      if (approvedLeave[0]) {
        throw Object.assign(new Error('H_PLUS_1_LEAVE_CONFLICT'), { code: 'H_PLUS_1_LEAVE_CONFLICT' });
      }

      const eligibility = evaluateLateCheckoutEligibility({
        workDate: target.workDate,
        today,
        hasCheckIn: Boolean(target.checkInAt),
        hasCheckOut: Boolean(target.checkOutAt),
        recordStatus: target.recordStatus,
      });

      if (!eligibility.eligible) {
        throw Object.assign(new Error(eligibility.code), { code: eligibility.code, message: eligibility.message });
      }

      const targetLat = ssotPolicy?.latitude ?? target.locLat;
      const targetLng = ssotPolicy?.longitude ?? target.locLng;
      const targetRadiusMeters = ssotPolicy?.radiusMeters ?? Number(target.radiusMeters ?? 0);
      const allowOutsideRadius = ssotPolicy?.allowCheckoutOutsideRadius ?? Boolean(target.allowCheckoutOutsideRadius ?? true);

      let checkoutOutsideRadius = Boolean(input.checkoutOutsideRadiusOverride ?? false);
      let resolvedDistanceMeters: number | null = null;
      let resolvedWithinRadius: boolean | null = null;
      let resolvedLocationPolicy: 'strict_radius' | 'outside_allowed' = allowOutsideRadius ? 'outside_allowed' : 'strict_radius';

      if (input.checkoutOutsideRadiusOverride === undefined) {
        const hasCoords =
          typeof input.latitude === 'number'
          && Number.isFinite(input.latitude)
          && typeof input.longitude === 'number'
          && Number.isFinite(input.longitude);
        const distanceMeters = hasCoords && targetLat !== null && targetLng !== null
          ? calculateDistanceMeters(
              { latitude: Number(targetLat), longitude: Number(targetLng) },
              { latitude: input.latitude!, longitude: input.longitude! },
            )
          : null;
        const locEval = evaluateVerificationLocation({
          action: 'check_out',
          distanceMeters,
          radiusMeters: targetRadiusMeters,
          allowCheckoutOutsideRadius: allowOutsideRadius,
        });
        if (!locEval.allowed) {
          throw Object.assign(new Error(locEval.code), { code: locEval.code, message: locEval.message });
        }
        checkoutOutsideRadius = locEval.checkoutOutsideRadius;
        resolvedDistanceMeters = distanceMeters;
        resolvedWithinRadius = locEval.withinRadius;
        resolvedLocationPolicy = locEval.locationPolicy;
      }

      const checkOutAt = now.toISOString();
      let photoId: string | null = null;

      if (storedPhoto && validatedPhoto) {
        const tokenHash = crypto.createHash('sha256').update(crypto.randomUUID()).digest('hex');
        const capturedClientIso = input.capturedAt && !Number.isNaN(new Date(input.capturedAt).getTime())
          ? new Date(input.capturedAt).toISOString()
          : checkOutAt;
        const hasCoords =
          typeof input.latitude === 'number'
          && Number.isFinite(input.latitude)
          && typeof input.longitude === 'number'
          && Number.isFinite(input.longitude);

        const insertedVerification = await tx
          .insert(verification)
          .values({
            tokenHash,
            userId: input.participantUserId,
            workSessionId: target.sessionId,
            action: 'check_out',
            status: 'consumed',
            expiresAt: addDaysIso(now, 1),
            consumedAt: checkOutAt,
            latitude: hasCoords ? input.latitude!.toFixed(7) : null,
            longitude: hasCoords ? input.longitude!.toFixed(7) : null,
            accuracyMeters: input.accuracyMeters !== undefined ? input.accuracyMeters.toFixed(2) : null,
            locationCapturedAt: capturedClientIso,
            distanceMeters: resolvedDistanceMeters !== null ? resolvedDistanceMeters.toFixed(2) : null,
            locationValidatedAt: checkOutAt,
            withinRadius: resolvedWithinRadius,
            locationPolicy: resolvedLocationPolicy,
          })
          .returning({ id: verification.id });

        const verificationId = insertedVerification[0]?.id;
        if (!verificationId) {
          throw new Error('VERIFICATION_CREATE_FAILED');
        }

        const insertedPhoto = await tx
          .insert(attendancePhotos)
          .values({
            userId: input.participantUserId,
            verificationId,
            privateStorageKey: storedPhoto.storageKey,
            mimeType: storedPhoto.mimeType,
            sizeBytes: storedPhoto.sizeBytes,
            sha256: storedPhoto.sha256,
            capturedAtClient: capturedClientIso,
            receivedAtServer: checkOutAt,
            status: 'available',
            retentionUntil: computePhotoRetentionUntilIso(now),
          })
          .returning({ id: attendancePhotos.id });

        if (!insertedPhoto[0]) {
          throw new Error('PHOTO_METADATA_CREATE_FAILED');
        }
        photoId = String(insertedPhoto[0].id);

        await tx
          .insert(attendance)
          .values({
            attendanceRecordId: target.recordId,
            verificationId,
            type: 'check_out',
            source: 'web',
            occurredAtServer: checkOutAt,
          })
          .onConflictDoNothing({ target: [attendance.attendanceRecordId, attendance.type] });
      }

      await tx
        .update(workSessions)
        .set({ status: 'completed', updatedAt: sql`CURRENT_TIMESTAMP(6)` })
        .where(eq(workSessions.id, target.sessionId));

      await tx
        .update(attendanceRecords)
        .set({
          status: 'completed',
          effectiveCheckOutAt: checkOutAt,
          checkoutOutsideRadius,
          version: sql`${attendanceRecords.version} + 1`,
          updatedAt: sql`CURRENT_TIMESTAMP(6)`,
        })
        .where(eq(attendanceRecords.id, target.recordId));

      pendingAudit = {
        actorUserId: Number.isFinite(actorUserId) ? actorUserId : null,
        authorityScope,
        action: 'missed_checkout_h_plus_1_submitted',
        entityType: 'attendance_record',
        entityId: String(target.recordId),
        safeChanges: {
          participantUserId: input.participantUserId,
          workDate: target.workDate,
          recoveredOn: today,
          previousStatus: target.recordStatus,
          nextStatus: 'completed',
          checkoutOutsideRadius,
          photoId,
          ...(faceDetection ? {
            faceDetection: {
              detected: faceDetection.detected,
              faceCount: faceDetection.faceCount,
              confidence: faceDetection.confidence,
              model: faceDetection.model,
            },
          } : {}),
        },
      };

      return {
        participant_user_id: String(input.participantUserId),
        work_date: target.workDate,
        recovered_on: today,
        status: 'completed' as const,
        check_out_at: checkOutAt,
        checkout_outside_radius: checkoutOutsideRadius,
        photo_id: photoId,
      };
    });

    if (pendingAudit) {
      logActivity(pendingAudit);
    }

    return committed;
  } catch (error) {
    if (storedPhoto) {
      await deletePrivatePhoto(storedPhoto.storageKey);
    }
    throw error;
  }
}
