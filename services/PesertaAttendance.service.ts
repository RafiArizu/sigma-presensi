import crypto from 'node:crypto';
import { and, eq, gte, isNull, lte, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import {
  absenseRequestInSigmaPresensi as absenceRequests,
  attendanceInSigmaPresensi as attendance,
  attendancePhotosInSigmaPresensi as attendancePhotos,
  attendanceRecordsInSigmaPresensi as attendanceRecords,
  idempotencyRecordsInSigmaPresensi as idempotencyRecords,
  locationInSigmaPresensi as locations,
  pesertaInSigmaPresensi as peserta,
  placementsInSigmaPresensi as placements,
  shiftsInSigmaPresensi as shifts,
  usersInSigmaPresensi as users,
  verificationInSigmaPresensi as verification,
  workSessionsInSigmaPresensi as workSessions,
} from '../db/schema/schema.js';
import { logActivity, type ActivityLogInput } from '../adapters/activityLogger.js';
import { verifyAttendanceFacePhoto } from '../adapters/faceDetector.js';
import { deletePrivatePhoto, parseValidatedPhotoDataUrl, savePrivatePhoto } from '../adapters/privatePhotoStorage.js';
import { findActiveShiftWithCoords } from '../models/PesertaPortalModel.js';
import { resolveLateToleranceParts } from '../models/StaffScheduleModel.js';
import { jakartaToday } from './accountCredentials.js';
import { computePhotoRetentionUntilIso } from './PhotoRetention.service.js';
import {
  buildShiftPolicySnapshot,
  calculateDistanceMeters,
  evaluateCheckInLateness,
  evaluateCheckInWindow,
  evaluateCheckOutWindow,
  evaluateVerificationLocation,
  formatLateDurationSeconds,
  resolveLateSeconds,
  validateLateCheckInReason,
} from './AttendancePolicy.service.js';
import { buildJakartaUtcTimestamp } from './DailyWorkSession.service.js';

export type ParticipantAttendanceSubmitInput = {
  participantUserId: number;
  action: 'check_in' | 'check_out';
  photoDataUrl: string;
  capturedAt?: string;
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  lateReason?: string;
  idempotencyKey?: string;
  source?: 'web' | 'quick_login';
  existingChallengeId?: number;
  authorityScopeOverride?: string;
};

export type ParticipantAttendanceSubmitResult = {
  work_date: string;
  action: 'check_in' | 'check_out';
  status: 'in_progress' | 'completed';
  occurred_at: string;
  distance_meters: number;
  within_radius: boolean;
  is_late: boolean;
  late_minutes: number;
  late_seconds: number;
  late_reason: string | null;
  checkout_outside_radius: boolean;
  photo_id: string;
  replayed?: boolean;
};

const MAX_ACCEPTABLE_ACCURACY_METERS = 2000;

function addDaysIso(date: Date, days: number): string {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000).toISOString();
}

export async function submitParticipantAttendance(
  input: ParticipantAttendanceSubmitInput,
): Promise<ParticipantAttendanceSubmitResult> {
  if (!Number.isFinite(input.accuracyMeters) || input.accuracyMeters < 0 || input.accuracyMeters > MAX_ACCEPTABLE_ACCURACY_METERS) {
    throw Object.assign(new Error('LOCATION_ACCURACY_UNACCEPTABLE'), {
      code: 'LOCATION_ACCURACY_UNACCEPTABLE',
      message: `Akurasi lokasi perangkat terlalu rendah (${Math.round(input.accuracyMeters)} m). Aktifkan GPS presisi tinggi dan coba lagi.`,
    });
  }

  const validatedPhoto = parseValidatedPhotoDataUrl(input.photoDataUrl);
  const now = new Date();
  const today = jakartaToday(now);
  const idempotencyKey = input.idempotencyKey?.trim() || null;
  const authorityScope = input.authorityScopeOverride ?? `peserta:${input.participantUserId}:${input.action}`;
  const requestFingerprint = crypto
    .createHash('sha256')
    .update(JSON.stringify({
      action: input.action,
      today,
      lat: Number(input.latitude.toFixed(6)),
      lng: Number(input.longitude.toFixed(6)),
      photoSha256: validatedPhoto.sha256,
      lateReason: input.lateReason?.trim() ?? '',
    }))
    .digest('hex');

  if (idempotencyKey) {
    const existingIdem = await db
      .select({
        requestFingerprint: idempotencyRecords.requestFingerprint,
        operationStatus: idempotencyRecords.operationStatus,
        resultReference: idempotencyRecords.resultReference,
      })
      .from(idempotencyRecords)
      .where(and(
        eq(idempotencyRecords.authorityScope, authorityScope),
        eq(idempotencyRecords.idempotencyKey, idempotencyKey),
      ))
      .limit(1);

    if (existingIdem[0]) {
      if (existingIdem[0].requestFingerprint !== requestFingerprint) {
        throw Object.assign(new Error('IDEMPOTENCY_CONFLICT'), {
          code: 'IDEMPOTENCY_CONFLICT',
          message: 'Kunci transaksi sudah dipakai untuk data presensi yang berbeda.',
        });
      }
      if (existingIdem[0].operationStatus === 'completed' && existingIdem[0].resultReference) {
        const cached = JSON.parse(existingIdem[0].resultReference) as ParticipantAttendanceSubmitResult;
        return { ...cached, replayed: true };
      }
    }
  }

  const ssotShift = await findActiveShiftWithCoords();
  let resolvedShift = ssotShift;
  let enforceCheckoutWindow = Boolean(ssotShift?.is_open_today);

  if (input.action === 'check_in') {
    if (!ssotShift) {
      throw Object.assign(new Error('ACTIVE_SHIFT_REQUIRED'), {
        code: 'ACTIVE_SHIFT_REQUIRED',
        message: 'Belum ada shift aktif yang ditetapkan oleh Staff Presensi.',
      });
    }
    if (!ssotShift.is_open_today) {
      throw Object.assign(new Error('SHIFT_CLOSED_TODAY'), {
        code: 'SHIFT_CLOSED_TODAY',
        message: `Shift "${ssotShift.nama_shift}" tidak beroperasi pada hari ini.`,
      });
    }
  } else if (!resolvedShift) {
    const sessionShiftRows = await db
      .select({
        shiftId: shifts.id,
        namaShift: shifts.namaShift,
        checkInOpenTime: shifts.checkInOpenTime,
        startShift: shifts.startShift,
        endShift: shifts.endShift,
        hari: shifts.hari,
        lateToleranceMinutes: shifts.lateToleranceMinutes,
        allowCheckoutOutsideRadius: shifts.allowCheckoutOutsideRadius,
        locationId: locations.id,
        alamat: locations.alamat,
        radiusMeters: locations.radiusMeters,
        locationLatitude: locations.latitude,
        locationLongitude: locations.longitude,
      })
      .from(workSessions)
      .innerJoin(shifts, eq(shifts.id, workSessions.shiftId))
      .innerJoin(locations, eq(locations.id, workSessions.locationId))
      .where(and(
        eq(workSessions.participantUserId, input.participantUserId),
        eq(workSessions.workDate, today),
      ))
      .limit(1);

    const fallbackRow = sessionShiftRows[0];
    if (!fallbackRow) {
      throw Object.assign(new Error('ACTIVE_SHIFT_REQUIRED'), {
        code: 'ACTIVE_SHIFT_REQUIRED',
        message: 'Belum ada shift aktif yang ditetapkan oleh Staff Presensi.',
      });
    }

    const fallbackTolerance = resolveLateToleranceParts({
      lateToleranceMinutes: Number(fallbackRow.lateToleranceMinutes ?? 5),
    });

    resolvedShift = {
      shift_id: String(fallbackRow.shiftId),
      nama_shift: fallbackRow.namaShift,
      check_in_open_time: fallbackRow.checkInOpenTime ?? fallbackRow.startShift,
      start_shift: fallbackRow.startShift,
      end_shift: fallbackRow.endShift,
      hari: fallbackRow.hari as never,
      late_tolerance_hours: fallbackTolerance.lateToleranceHours,
      late_tolerance_minute: fallbackTolerance.lateToleranceMinute,
      late_tolerance_minutes: fallbackTolerance.lateToleranceMinutes,
      allow_checkout_outside_radius: Boolean(fallbackRow.allowCheckoutOutsideRadius ?? true),
      shift_status: 'Non Aktif',
      location_id: String(fallbackRow.locationId),
      alamat: fallbackRow.alamat,
      radius_meters: fallbackRow.radiusMeters,
      is_open_today: false,
      today_day: today,
      location_latitude: fallbackRow.locationLatitude,
      location_longitude: fallbackRow.locationLongitude,
    };
    enforceCheckoutWindow = false;
  }

  const activeShift = resolvedShift!;

  const distanceMeters = calculateDistanceMeters(
    {
      latitude: Number(activeShift.location_latitude),
      longitude: Number(activeShift.location_longitude),
    },
    {
      latitude: input.latitude,
      longitude: input.longitude,
    },
  );

  const locationEval = evaluateVerificationLocation({
    action: input.action,
    distanceMeters,
    radiusMeters: Number(activeShift.radius_meters),
    allowCheckoutOutsideRadius: activeShift.allow_checkout_outside_radius,
  });

  if (!locationEval.allowed) {
    throw Object.assign(new Error(locationEval.code), {
      code: locationEval.code,
      message: `${locationEval.message} (Jarak Anda: ${Math.round(distanceMeters)} m, batas radius: ${Math.round(Number(activeShift.radius_meters))} m).`,
    });
  }

  let lateness = { isLate: false, lateMinutes: 0, lateSeconds: 0 };
  let normalizedLateReason: string | null = null;
  if (input.action === 'check_in') {
    const checkInWindow = evaluateCheckInWindow({
      checkInAt: now,
      workDate: today,
      checkInOpenTime: activeShift.check_in_open_time,
      startShift: activeShift.start_shift,
      endShift: activeShift.end_shift,
    });
    if (!checkInWindow.allowed) {
      throw Object.assign(new Error(checkInWindow.code), {
        code: checkInWindow.code,
        message: checkInWindow.message,
      });
    }

    const evaluated = evaluateCheckInLateness({
      checkInAt: now,
      workDate: today,
      startShift: activeShift.start_shift,
      lateToleranceMinutes: activeShift.late_tolerance_minutes,
    });
    lateness = { isLate: evaluated.isLate, lateMinutes: evaluated.lateMinutes, lateSeconds: evaluated.lateSeconds };
    const lateReasonCheck = validateLateCheckInReason(evaluated.isLate, input.lateReason);
    if (!lateReasonCheck.valid) {
      throw Object.assign(new Error(lateReasonCheck.code), {
        code: lateReasonCheck.code,
        isLate: true,
        lateMinutes: evaluated.lateMinutes,
        lateSeconds: evaluated.lateSeconds,
        message: `${lateReasonCheck.message} (Terlambat ${formatLateDurationSeconds(evaluated.lateSeconds)}).`,
      });
    }
    normalizedLateReason = lateReasonCheck.normalizedReason;
  } else if (enforceCheckoutWindow) {
    const checkOutWindow = evaluateCheckOutWindow({
      checkOutAt: now,
      workDate: today,
      endShift: activeShift.end_shift,
    });
    if (!checkOutWindow.allowed) {
      throw Object.assign(new Error(checkOutWindow.code), {
        code: checkOutWindow.code,
        message: checkOutWindow.message,
      });
    }
  }

  const faceDetection = await verifyAttendanceFacePhoto({
    buffer: validatedPhoto.buffer,
    participantUserId: input.participantUserId,
    action: input.action,
    source: input.source ?? 'web',
    workDate: today,
  });

  const storedPhoto = await savePrivatePhoto({
    participantUserId: input.participantUserId,
    dataUrl: input.photoDataUrl,
    monthPartition: today.slice(0, 7),
  });

  try {
    let pendingAudit: ActivityLogInput | null = null;
    const result = await db.transaction(async (tx) => {
      const participantRows = await tx
        .select({ userId: peserta.userId })
        .from(peserta)
        .innerJoin(users, eq(users.id, peserta.userId))
        .innerJoin(placements, eq(placements.participantUserId, peserta.userId))
        .where(and(
          eq(peserta.userId, input.participantUserId),
          eq(users.role, 'peserta'),
          eq(users.status, 'active'),
          isNull(users.deletedAt),
          isNull(peserta.deletedAt),
          isNull(placements.deletedAt),
          eq(placements.status, 'Aktif'),
          lte(peserta.mulaiPrakerin, today),
          gte(peserta.selesaiPrakerin, today),
        ))
        .limit(1);

      if (!participantRows[0]) {
        throw Object.assign(new Error('PARTICIPANT_NOT_ACTIVE'), {
          code: 'PARTICIPANT_NOT_ACTIVE',
          message: 'Akun atau masa penempatan peserta tidak aktif hari ini.',
        });
      }

      const approvedLeave = await tx
        .select({ id: absenceRequests.id })
        .from(absenceRequests)
        .where(and(
          eq(absenceRequests.participantUserId, input.participantUserId),
          eq(absenceRequests.status, 'approved'),
          lte(absenceRequests.startDate, today),
          gte(absenceRequests.endDate, today),
        ))
        .limit(1);

      if (approvedLeave[0]) {
        throw Object.assign(new Error('ABSENCE_LEAVE_CONFLICT'), {
          code: 'ABSENCE_LEAVE_CONFLICT',
          message: 'Anda memiliki izin yang telah disetujui untuk hari ini.',
        });
      }

      const existingSessions = await tx
        .select({
          id: workSessions.id,
          shiftId: workSessions.shiftId,
          locationId: workSessions.locationId,
          policySnapshot: workSessions.policySnapshot,
          status: workSessions.status,
          startAtUtc: workSessions.startAtUtc,
          endAtUtc: workSessions.endAtUtc,
        })
        .from(workSessions)
        .where(and(
          eq(workSessions.participantUserId, input.participantUserId),
          eq(workSessions.workDate, today),
        ))
        .limit(1);

      const targetShiftId = Number(activeShift.shift_id);
      const targetLocationId = Number(activeShift.location_id);
      const targetStartAtUtc = buildJakartaUtcTimestamp(today, activeShift.start_shift);
      const targetEndAtUtc = buildJakartaUtcTimestamp(today, activeShift.end_shift);
      const targetPolicySnapshot = buildShiftPolicySnapshot(activeShift);
      const existingSession = existingSessions[0];
      let sessionId = existingSession?.id;

      if (!sessionId) {
        if (input.action === 'check_out') {
          throw Object.assign(new Error('CHECKIN_REQUIRED'), {
            code: 'CHECKIN_REQUIRED',
            message: 'Presensi pulang membutuhkan presensi masuk terlebih dahulu pada hari yang sama.',
          });
        }
        const insertedSession = await tx
          .insert(workSessions)
          .values({
            shiftId: targetShiftId,
            participantUserId: input.participantUserId,
            policySnapshot: targetPolicySnapshot,
            locationId: targetLocationId,
            workDate: today,
            startAtUtc: targetStartAtUtc,
            endAtUtc: targetEndAtUtc,
            timezone: 'Asia/Jakarta',
            status: 'planned',
          })
          .returning({ id: workSessions.id });
        sessionId = insertedSession[0]?.id;
      }

      if (!sessionId) {
        throw new Error('WORK_SESSION_UNAVAILABLE');
      }

      const existingRecords = await tx
        .select({
          id: attendanceRecords.id,
          status: attendanceRecords.status,
          effectiveCheckInAt: attendanceRecords.effectiveCheckInAt,
          effectiveCheckOutAt: attendanceRecords.effectiveCheckOutAt,
          isLate: attendanceRecords.isLate,
          lateMinutes: attendanceRecords.lateMinutes,
          lateSeconds: attendanceRecords.lateSeconds,
          lateReason: attendanceRecords.lateReason,
        })
        .from(attendanceRecords)
        .where(eq(attendanceRecords.workSessionId, sessionId))
        .limit(1);

      let record = existingRecords[0];
      if (!record) {
        const insertedRecord = await tx
          .insert(attendanceRecords)
          .values({ workSessionId: sessionId, status: 'not_started' })
          .returning({
            id: attendanceRecords.id,
            status: attendanceRecords.status,
            effectiveCheckInAt: attendanceRecords.effectiveCheckInAt,
            effectiveCheckOutAt: attendanceRecords.effectiveCheckOutAt,
            isLate: attendanceRecords.isLate,
            lateMinutes: attendanceRecords.lateMinutes,
            lateSeconds: attendanceRecords.lateSeconds,
            lateReason: attendanceRecords.lateReason,
          });
        record = insertedRecord[0];
      }

      if (!record) {
        throw new Error('ATTENDANCE_RECORD_UNAVAILABLE');
      }

      if (existingSession) {
        const scheduleChanged = (
          existingSession.shiftId !== targetShiftId
          || new Date(existingSession.startAtUtc).getTime() !== new Date(targetStartAtUtc).getTime()
          || new Date(existingSession.endAtUtc).getTime() !== new Date(targetEndAtUtc).getTime()
        );
        const metadataChanged = (
          scheduleChanged
          || existingSession.locationId !== targetLocationId
          || JSON.stringify(existingSession.policySnapshot) !== JSON.stringify(targetPolicySnapshot)
        );
        const shiftStillOpen = new Date(targetEndAtUtc).getTime() > now.getTime();
        const shouldReopenAbsent = (
          input.action === 'check_in'
          && existingSession.status === 'cancelled'
          && (record.status === 'absent' || record.status === 'not_started')
          && !record.effectiveCheckInAt
          && !record.effectiveCheckOutAt
          && scheduleChanged
          && shiftStillOpen
        );

        if (shouldReopenAbsent) {
          await tx
            .update(workSessions)
            .set({
              shiftId: targetShiftId,
              locationId: targetLocationId,
              policySnapshot: targetPolicySnapshot,
              startAtUtc: targetStartAtUtc,
              endAtUtc: targetEndAtUtc,
              status: 'planned',
              updatedAt: sql`CURRENT_TIMESTAMP(6)`,
            })
            .where(eq(workSessions.id, sessionId));

          if (record.status !== 'not_started') {
            await tx
              .update(attendanceRecords)
              .set({
                status: 'not_started',
                version: sql`${attendanceRecords.version} + 1`,
                updatedAt: sql`CURRENT_TIMESTAMP(6)`,
              })
              .where(eq(attendanceRecords.id, record.id));
            record = { ...record, status: 'not_started' };
          }
        } else if (existingSession.status !== 'completed' && (record.status !== 'absent' || input.action === 'check_out') && metadataChanged) {
          await tx
            .update(workSessions)
            .set({
              shiftId: targetShiftId,
              locationId: targetLocationId,
              policySnapshot: targetPolicySnapshot,
              startAtUtc: targetStartAtUtc,
              endAtUtc: targetEndAtUtc,
              updatedAt: sql`CURRENT_TIMESTAMP(6)`,
            })
            .where(eq(workSessions.id, sessionId));
        }
      }

      const hasCheckedIn = record.status === 'in_progress' || record.status === 'completed' || Boolean(record.effectiveCheckInAt);
      const hasCheckedOut = record.status === 'completed' || Boolean(record.effectiveCheckOutAt);

      if (input.action === 'check_in') {
        if (hasCheckedIn) {
          throw Object.assign(new Error('ALREADY_CHECKED_IN'), {
            code: 'ALREADY_CHECKED_IN',
            message: 'Presensi masuk hari ini sudah tercatat.',
          });
        }
        if (record.status === 'absent') {
          throw Object.assign(new Error('SESSION_ALREADY_CLOSED'), {
            code: 'SESSION_ALREADY_CLOSED',
            message: 'Sesi kerja hari ini sudah ditutup sebagai tidak hadir.',
          });
        }
      } else {
        if (!hasCheckedIn) {
          throw Object.assign(new Error('CHECKIN_REQUIRED'), {
            code: 'CHECKIN_REQUIRED',
            message: 'Presensi pulang hanya dapat dilakukan setelah presensi masuk.',
          });
        }
        if (hasCheckedOut) {
          throw Object.assign(new Error('ALREADY_CHECKED_OUT'), {
            code: 'ALREADY_CHECKED_OUT',
            message: 'Presensi pulang hari ini sudah tercatat.',
          });
        }
      }

      const occurredAtIso = now.toISOString();
      const capturedClientIso = input.capturedAt && !Number.isNaN(new Date(input.capturedAt).getTime())
        ? new Date(input.capturedAt).toISOString()
        : occurredAtIso;

      let verificationId: number | undefined;
      if (input.existingChallengeId !== undefined) {
        const consumedRows = await tx
          .update(verification)
          .set({
            status: 'consumed',
            consumedAt: occurredAtIso,
            latitude: input.latitude.toFixed(7),
            longitude: input.longitude.toFixed(7),
            accuracyMeters: input.accuracyMeters.toFixed(2),
            locationCapturedAt: capturedClientIso,
            distanceMeters: distanceMeters.toFixed(2),
            locationValidatedAt: occurredAtIso,
            withinRadius: locationEval.withinRadius,
            locationPolicy: locationEval.locationPolicy,
          })
          .where(and(
            eq(verification.id, input.existingChallengeId),
            eq(verification.userId, input.participantUserId),
            eq(verification.workSessionId, sessionId),
            eq(verification.action, input.action),
            eq(verification.status, 'issued'),
            isNull(verification.consumedAt),
            gte(verification.expiresAt, occurredAtIso),
          ))
          .returning({ id: verification.id });

        verificationId = consumedRows[0]?.id;
        if (!verificationId) {
          throw Object.assign(new Error('CHALLENGE_ALREADY_USED'), {
            code: 'CHALLENGE_ALREADY_USED',
            message: 'Token presensi cepat sudah digunakan atau kedaluwarsa. Silakan verifikasi ulang.',
          });
        }
      } else {
        const tokenHash = crypto.createHash('sha256').update(crypto.randomUUID()).digest('hex');
        const insertedVerification = await tx
          .insert(verification)
          .values({
            tokenHash,
            userId: input.participantUserId,
            workSessionId: sessionId,
            action: input.action,
            status: 'consumed',
            expiresAt: addDaysIso(now, 1),
            consumedAt: occurredAtIso,
            latitude: input.latitude.toFixed(7),
            longitude: input.longitude.toFixed(7),
            accuracyMeters: input.accuracyMeters.toFixed(2),
            locationCapturedAt: capturedClientIso,
            distanceMeters: distanceMeters.toFixed(2),
            locationValidatedAt: occurredAtIso,
            withinRadius: locationEval.withinRadius,
            locationPolicy: locationEval.locationPolicy,
          })
          .returning({ id: verification.id });

        verificationId = insertedVerification[0]?.id;
      }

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
          receivedAtServer: occurredAtIso,
          status: 'available',
          retentionUntil: computePhotoRetentionUntilIso(now),
        })
        .returning({ id: attendancePhotos.id });

      const photoId = insertedPhoto[0]?.id;
      if (!photoId) {
        throw new Error('PHOTO_METADATA_CREATE_FAILED');
      }

      await tx.insert(attendance).values({
        attendanceRecordId: record.id,
        verificationId,
        type: input.action,
        source: input.source ?? 'web',
        occurredAtServer: occurredAtIso,
      });

      const nextStatus = input.action === 'check_in' ? 'in_progress' : 'completed';

      await tx
        .update(workSessions)
        .set({ status: nextStatus, updatedAt: sql`CURRENT_TIMESTAMP(6)` })
        .where(eq(workSessions.id, sessionId));

      await tx
        .update(attendanceRecords)
        .set(input.action === 'check_in'
          ? {
              status: 'in_progress',
              effectiveCheckInAt: occurredAtIso,
              isLate: lateness.isLate,
              lateMinutes: lateness.lateMinutes,
              lateSeconds: lateness.lateSeconds,
              lateReason: normalizedLateReason,
              version: sql`${attendanceRecords.version} + 1`,
              updatedAt: sql`CURRENT_TIMESTAMP(6)`,
            }
          : {
              status: 'completed',
              effectiveCheckOutAt: occurredAtIso,
              checkoutOutsideRadius: locationEval.checkoutOutsideRadius,
              version: sql`${attendanceRecords.version} + 1`,
              updatedAt: sql`CURRENT_TIMESTAMP(6)`,
            })
        .where(eq(attendanceRecords.id, record.id));

      const responsePayload: ParticipantAttendanceSubmitResult = {
        work_date: today,
        action: input.action,
        status: nextStatus,
        occurred_at: occurredAtIso,
        distance_meters: distanceMeters,
        within_radius: Boolean(locationEval.withinRadius),
        is_late: input.action === 'check_in' ? lateness.isLate : Boolean(record.isLate),
        late_minutes: input.action === 'check_in' ? lateness.lateMinutes : Number(record.lateMinutes ?? 0),
        late_seconds: input.action === 'check_in'
          ? lateness.lateSeconds
          : resolveLateSeconds(record.lateSeconds, record.lateMinutes),
        late_reason: input.action === 'check_in' ? normalizedLateReason : (record.lateReason ?? null),
        checkout_outside_radius: input.action === 'check_out' ? locationEval.checkoutOutsideRadius : false,
        photo_id: String(photoId),
      };

      if (idempotencyKey) {
        await tx.insert(idempotencyRecords).values({
          challengeId: verificationId,
          authorityScope,
          idempotencyKey,
          requestFingerprint,
          operationStatus: 'completed',
          resultReference: JSON.stringify(responsePayload),
          responseStatus: 200,
          expiresAt: addDaysIso(now, 1),
        });
      }

      pendingAudit = {
        actorUserId: input.participantUserId,
        authorityScope: input.source === 'quick_login' ? 'quick_login' : 'peserta',
        action: input.action === 'check_in' ? 'participant_check_in' : 'participant_check_out',
        entityType: 'attendance_record',
        entityId: String(record.id),
        safeChanges: {
          participantUserId: input.participantUserId,
          workDate: today,
          source: input.source ?? 'web',
          distanceMeters,
          withinRadius: locationEval.withinRadius,
          isLate: responsePayload.is_late,
          lateMinutes: responsePayload.late_minutes,
          lateSeconds: responsePayload.late_seconds,
          checkoutOutsideRadius: responsePayload.checkout_outside_radius,
          faceDetection: {
            detected: faceDetection.detected,
            faceCount: faceDetection.faceCount,
            confidence: faceDetection.confidence,
            model: faceDetection.model,
          },
        },
      };

      return responsePayload;
    });

    if (pendingAudit) {
      logActivity(pendingAudit);
    }

    return result;
  } catch (error) {
    await deletePrivatePhoto(storedPhoto.storageKey);
    throw error;
  }
}
