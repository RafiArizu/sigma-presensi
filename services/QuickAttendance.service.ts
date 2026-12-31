import crypto from 'node:crypto';
import { and, desc, eq, gte, isNull, lte, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import {
  absenseRequestInSigmaPresensi as absenceRequests,
  attendanceRecordsInSigmaPresensi as attendanceRecords,
  idempotencyRecordsInSigmaPresensi as idempotencyRecords,
  pesertaInSigmaPresensi as peserta,
  placementsInSigmaPresensi as placements,
  verificationInSigmaPresensi as verification,
  workSessionsInSigmaPresensi as workSessions,
} from '../db/schema/schema.js';
import { findActiveShiftWithCoords } from '../models/PesertaPortalModel.js';
import { UserModel } from '../models/UserModel.js';
import { logActivity } from '../adapters/activityLogger.js';
import { parseValidatedPhotoDataUrl } from '../adapters/privatePhotoStorage.js';
import { jakartaToday } from './accountCredentials.js';
import { evaluateCheckInWindow, evaluateCheckOutWindow } from './AttendancePolicy.service.js';
import { ensureTodayWorkSessions } from './DailyWorkSession.service.js';
import { verifyPasswordConstantTime } from './password.js';
import {
  submitParticipantAttendance,
  type ParticipantAttendanceSubmitResult,
} from './PesertaAttendance.service.js';

const QUICK_CHALLENGE_TTL_MINUTES = 5;

export type QuickAttendanceAction = 'check_in' | 'check_out';

export type QuickAttendanceChallengeResult = {
  challengeToken: string;
  expiresAt: string;
  action: QuickAttendanceAction;
  work_date: string;
  shift: {
    shift_id: string;
    nama_shift: string;
    check_in_open_time: string;
    start_shift: string;
    end_shift: string;
    late_tolerance_minutes: number;
    allow_checkout_outside_radius: boolean;
    alamat: string;
    radius_meters: string;
    location_latitude: string;
    location_longitude: string;
  };
};

function hashQuickToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function throwDomainError(code: string, message: string): never {
  throw Object.assign(new Error(code), { code, message });
}

export async function issueQuickAttendanceChallenge(input: {
  identifier: string;
  password: string;
  action: QuickAttendanceAction;
  now?: Date;
}): Promise<QuickAttendanceChallengeResult> {
  const isEmailIdentifier = input.identifier.includes('@');
  const user = isEmailIdentifier
    ? await UserModel.findByEmail(input.identifier)
    : await UserModel.findByUsername(input.identifier);

  const passwordMatches = await verifyPasswordConstantTime(user?.password_hash, input.password);

  if (!user || user.status !== 'active' || user.role !== 'peserta' || !passwordMatches) {
    logActivity({
      actorUserId: user && /^\d+$/.test(user.id) ? Number(user.id) : null,
      authorityScope: 'auth_quick_attendance',
      action: 'quick_attendance_auth_failed',
      entityType: 'user',
      entityId: user ? user.id : null,
      safeChanges: {
        action: input.action,
        identifierType: isEmailIdentifier ? 'email' : 'username',
        reason: !user ? 'user_not_found' : !passwordMatches ? 'invalid_password' : 'account_ineligible',
      },
    });
    throwDomainError('INVALID_CREDENTIALS', 'Username/email atau password salah.');
  }

  const participantUserId = Number(user.id);
  const now = input.now ?? new Date();
  const today = jakartaToday(now);

  const activePlacementRows = await db
    .select({
      placementId: placements.id,
      mulaiPrakerin: peserta.mulaiPrakerin,
      selesaiPrakerin: peserta.selesaiPrakerin,
    })
    .from(placements)
    .innerJoin(peserta, eq(peserta.userId, placements.participantUserId))
    .where(and(
      eq(placements.participantUserId, participantUserId),
      eq(placements.status, 'Aktif'),
      isNull(placements.deletedAt),
      isNull(peserta.deletedAt),
    ))
    .orderBy(desc(placements.createdAt))
    .limit(1);

  const activePlacement = activePlacementRows[0];
  if (!activePlacement || activePlacement.mulaiPrakerin > today || activePlacement.selesaiPrakerin < today) {
    throwDomainError('PARTICIPANT_NOT_ACTIVE', 'Penempatan peserta sedang tidak aktif atau di luar periode prakerin.');
  }

  const ssotShift = await findActiveShiftWithCoords();
  if (!ssotShift) {
    throwDomainError('ACTIVE_SHIFT_REQUIRED', 'Belum ada shift aktif yang ditetapkan oleh Staff Presensi.');
  }

  if (input.action === 'check_in') {
    if (!ssotShift.is_open_today) {
      throwDomainError('SHIFT_CLOSED_TODAY', `Shift "${ssotShift.nama_shift}" tidak beroperasi pada hari ini.`);
    }

    const windowEval = evaluateCheckInWindow({
      checkInAt: now,
      workDate: today,
      checkInOpenTime: ssotShift.check_in_open_time,
      startShift: ssotShift.start_shift,
      endShift: ssotShift.end_shift,
    });
    if (!windowEval.allowed) {
      throwDomainError(windowEval.code, windowEval.message);
    }

    const approvedLeaveRows = await db
      .select({ type: absenceRequests.type })
      .from(absenceRequests)
      .where(and(
        eq(absenceRequests.participantUserId, participantUserId),
        eq(absenceRequests.status, 'approved'),
        lte(absenceRequests.startDate, today),
        gte(absenceRequests.endDate, today),
      ))
      .limit(1);

    if (approvedLeaveRows[0]) {
      throwDomainError(
        'ABSENCE_LEAVE_CONFLICT',
        `Hari ini Anda tercatat ${approvedLeaveRows[0].type} yang telah disetujui sehingga tidak perlu presensi.`,
      );
    }
  } else if (ssotShift.is_open_today) {
    const checkoutWindow = evaluateCheckOutWindow({
      checkOutAt: now,
      workDate: today,
      endShift: ssotShift.end_shift,
    });
    if (!checkoutWindow.allowed) {
      throwDomainError(checkoutWindow.code, checkoutWindow.message);
    }
  }

  await ensureTodayWorkSessions(now, { participantUserIds: [participantUserId] });

  const sessionRows = await db
    .select({
      workSessionId: workSessions.id,
      recordStatus: attendanceRecords.status,
      effectiveCheckInAt: attendanceRecords.effectiveCheckInAt,
      effectiveCheckOutAt: attendanceRecords.effectiveCheckOutAt,
    })
    .from(workSessions)
    .leftJoin(attendanceRecords, eq(attendanceRecords.workSessionId, workSessions.id))
    .where(and(
      eq(workSessions.participantUserId, participantUserId),
      eq(workSessions.workDate, today),
    ))
    .orderBy(desc(workSessions.id))
    .limit(1);

  const sessionRow = sessionRows[0];
  if (!sessionRow) {
    throwDomainError('ACTIVE_SHIFT_REQUIRED', 'Sesi presensi hari ini belum tersedia.');
  }

  const hasCheckedIn = sessionRow.recordStatus === 'in_progress'
    || sessionRow.recordStatus === 'completed'
    || Boolean(sessionRow.effectiveCheckInAt);
  const hasCheckedOut = sessionRow.recordStatus === 'completed' || Boolean(sessionRow.effectiveCheckOutAt);

  if (input.action === 'check_in') {
    if (hasCheckedIn) {
      throwDomainError('ALREADY_CHECKED_IN', 'Presensi masuk hari ini sudah tercatat.');
    }
    if (sessionRow.recordStatus === 'absent') {
      throwDomainError('SESSION_ALREADY_CLOSED', 'Sesi kerja hari ini sudah ditutup sebagai tidak hadir.');
    }
  } else {
    if (!hasCheckedIn) {
      throwDomainError('CHECKIN_REQUIRED', 'Presensi pulang hanya dapat dilakukan setelah presensi masuk.');
    }
    if (hasCheckedOut) {
      throwDomainError('ALREADY_CHECKED_OUT', 'Presensi pulang hari ini sudah tercatat.');
    }
  }

  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashQuickToken(rawToken);
  const expiresAt = new Date(now.getTime() + QUICK_CHALLENGE_TTL_MINUTES * 60 * 1000).toISOString();

  await db.insert(verification).values({
    tokenHash,
    userId: participantUserId,
    workSessionId: sessionRow.workSessionId,
    action: input.action,
    status: 'issued',
    expiresAt,
    locationPolicy: input.action === 'check_out' && ssotShift.allow_checkout_outside_radius
      ? 'outside_allowed'
      : 'strict_radius',
  });

  return {
    challengeToken: rawToken,
    expiresAt,
    action: input.action,
    work_date: today,
    shift: {
      shift_id: ssotShift.shift_id,
      nama_shift: ssotShift.nama_shift,
      check_in_open_time: ssotShift.check_in_open_time,
      start_shift: ssotShift.start_shift,
      end_shift: ssotShift.end_shift,
      late_tolerance_minutes: ssotShift.late_tolerance_minutes,
      allow_checkout_outside_radius: ssotShift.allow_checkout_outside_radius,
      alamat: ssotShift.alamat,
      radius_meters: ssotShift.radius_meters,
      location_latitude: ssotShift.location_latitude,
      location_longitude: ssotShift.location_longitude,
    },
  };
}

export async function submitQuickAttendance(input: {
  challengeToken: string;
  action: QuickAttendanceAction;
  photoDataUrl: string;
  capturedAt?: string;
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  lateReason?: string;
  idempotencyKey?: string;
}): Promise<ParticipantAttendanceSubmitResult> {
  const tokenHash = hashQuickToken(input.challengeToken.trim());
  const rows = await db
    .select({
      id: verification.id,
      userId: verification.userId,
      workSessionId: verification.workSessionId,
      action: verification.action,
      status: verification.status,
      expiresAt: verification.expiresAt,
      consumedAt: verification.consumedAt,
    })
    .from(verification)
    .where(eq(verification.tokenHash, tokenHash))
    .limit(1);

  const challenge = rows[0];
  if (!challenge) {
    throwDomainError('INVALID_QUICK_CHALLENGE', 'Token presensi cepat tidak valid atau sudah kedaluwarsa.');
  }

  if (challenge.action !== input.action) {
    throwDomainError('CHALLENGE_ACTION_MISMATCH', 'Token presensi cepat tidak sesuai dengan aksi yang dipilih.');
  }

  const authorityScope = `quick:${challenge.id}`;
  const idempotencyKey = input.idempotencyKey?.trim() || null;

  if (idempotencyKey && (challenge.status === 'consumed' || challenge.consumedAt !== null)) {
    const validatedPhoto = parseValidatedPhotoDataUrl(input.photoDataUrl);
    const today = jakartaToday(new Date());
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
        throwDomainError('IDEMPOTENCY_CONFLICT', 'Kunci transaksi sudah dipakai untuk data presensi yang berbeda.');
      }
      if (existingIdem[0].operationStatus === 'completed' && existingIdem[0].resultReference) {
        const cached = JSON.parse(existingIdem[0].resultReference) as ParticipantAttendanceSubmitResult;
        return { ...cached, replayed: true };
      }
    }
  }

  if (challenge.status !== 'issued' || challenge.consumedAt !== null) {
    throwDomainError('CHALLENGE_ALREADY_USED', 'Token presensi cepat sudah digunakan. Silakan verifikasi ulang.');
  }

  if (new Date(challenge.expiresAt).getTime() <= Date.now()) {
    await db
      .update(verification)
      .set({ status: 'expired' })
      .where(and(eq(verification.id, challenge.id), eq(verification.status, 'issued')));
    throwDomainError('CHALLENGE_EXPIRED', 'Token presensi cepat sudah kedaluwarsa. Silakan verifikasi ulang.');
  }

  return submitParticipantAttendance({
    participantUserId: challenge.userId,
    action: input.action,
    photoDataUrl: input.photoDataUrl,
    capturedAt: input.capturedAt,
    latitude: input.latitude,
    longitude: input.longitude,
    accuracyMeters: input.accuracyMeters,
    lateReason: input.lateReason,
    idempotencyKey: idempotencyKey ?? undefined,
    source: 'quick_login',
    existingChallengeId: challenge.id,
    authorityScopeOverride: authorityScope,
  });
}

export async function revokeQuickAttendanceChallenge(challengeToken: string): Promise<void> {
  if (!challengeToken.trim()) return;
  const tokenHash = hashQuickToken(challengeToken.trim());
  await db
    .update(verification)
    .set({ status: 'revoked', consumedAt: sql`CURRENT_TIMESTAMP(6)` })
    .where(and(eq(verification.tokenHash, tokenHash), eq(verification.status, 'issued'), isNull(verification.consumedAt)));
}
