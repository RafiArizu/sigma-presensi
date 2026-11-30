import crypto from 'node:crypto';
import { and, eq, gte, isNull, lte, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import {
  absenseRequestInSigmaPresensi as absenceRequests,
  attendanceInSigmaPresensi as attendance,
  attendanceRecordsInSigmaPresensi as attendanceRecords,
  auditEventsInSigmaPresensi as auditEvents,
  locationInSigmaPresensi as locations,
  pesertaInSigmaPresensi as peserta,
  placementsInSigmaPresensi as placements,
  shiftsInSigmaPresensi as shifts,
  usersInSigmaPresensi as users,
  workSessionsInSigmaPresensi as workSessions,
} from '../db/schema/schema.js';
import { jakartaToday } from './accountCredentials.js';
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
  latitude?: number | null;
  longitude?: number | null;
  actorUserId?: number;
  authorityScope?: 'peserta' | 'staff_presensi';
  checkoutOutsideRadiusOverride?: boolean;
  now?: Date;
};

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

export async function getParticipantEligibleMissedCheckout(
  participantUserId: number,
  now: Date = new Date(),
): Promise<MissedCheckoutCandidate | null> {
  const activeParticipant = await findActiveParticipant(participantUserId);
  if (!activeParticipant) return null;

  const today = jakartaToday(now);
  const yesterday = shiftIsoDate(today, -1);

  const [sessionRows, approvedLeaveRows] = await Promise.all([
    db
      .select({
        workDate: workSessions.workDate,
        recordStatus: attendanceRecords.status,
        isLate: attendanceRecords.isLate,
        lateMinutes: attendanceRecords.lateMinutes,
        lateReason: attendanceRecords.lateReason,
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
      .innerJoin(shifts, eq(shifts.id, workSessions.shiftId))
      .innerJoin(locations, eq(locations.id, workSessions.locationId))
      .leftJoin(attendance, eq(attendance.attendanceRecordId, attendanceRecords.id))
      .where(and(eq(workSessions.participantUserId, participantUserId), eq(workSessions.workDate, yesterday)))
      .groupBy(
        workSessions.workDate,
        attendanceRecords.status,
        attendanceRecords.isLate,
        attendanceRecords.lateMinutes,
        attendanceRecords.lateReason,
        attendanceRecords.effectiveCheckInAt,
        attendanceRecords.effectiveCheckOutAt,
        shifts.allowCheckoutOutsideRadius,
        locations.id,
        locations.alamat,
        locations.latitude,
        locations.longitude,
        locations.radiusMeters,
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

  return {
    work_date: row.workDate,
    check_in_at: row.checkInAt,
    is_late: Boolean(row.isLate),
    late_minutes: Number(row.lateMinutes ?? 0),
    late_reason: row.lateReason ?? null,
    allow_checkout_outside_radius: Boolean(row.allowCheckoutOutsideRadius ?? true),
    location: {
      id: String(row.locationId),
      alamat: row.alamat,
      latitude: row.latitude,
      longitude: row.longitude,
      radius_meters: Number(row.radiusMeters),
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

  return db.transaction(async (tx) => {
    const sessionRows = await tx
      .select({
        sessionId: workSessions.id,
        recordId: attendanceRecords.id,
        workDate: workSessions.workDate,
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
      .innerJoin(shifts, eq(shifts.id, workSessions.shiftId))
      .innerJoin(locations, eq(locations.id, workSessions.locationId))
      .leftJoin(attendance, eq(attendance.attendanceRecordId, attendanceRecords.id))
      .where(and(
        eq(workSessions.participantUserId, input.participantUserId),
        eq(workSessions.workDate, targetWorkDate),
      ))
      .groupBy(
        workSessions.id,
        attendanceRecords.id,
        workSessions.workDate,
        attendanceRecords.status,
        attendanceRecords.effectiveCheckInAt,
        attendanceRecords.effectiveCheckOutAt,
        shifts.allowCheckoutOutsideRadius,
        locations.latitude,
        locations.longitude,
        locations.radiusMeters,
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

    let checkoutOutsideRadius = Boolean(input.checkoutOutsideRadiusOverride ?? false);
    if (input.checkoutOutsideRadiusOverride === undefined) {
      const hasCoords =
        typeof input.latitude === 'number'
        && Number.isFinite(input.latitude)
        && typeof input.longitude === 'number'
        && Number.isFinite(input.longitude);
      const distanceMeters = hasCoords
        ? calculateDistanceMeters(
            { latitude: Number(target.locLat), longitude: Number(target.locLng) },
            { latitude: input.latitude!, longitude: input.longitude! },
          )
        : null;
      const locEval = evaluateVerificationLocation({
        action: 'check_out',
        distanceMeters,
        radiusMeters: Number(target.radiusMeters),
        allowCheckoutOutsideRadius: Boolean(target.allowCheckoutOutsideRadius ?? true),
      });
      if (!locEval.allowed) {
        throw Object.assign(new Error(locEval.code), { code: locEval.code, message: locEval.message });
      }
      checkoutOutsideRadius = locEval.checkoutOutsideRadius;
    }

    const checkOutAt = now.toISOString();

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

    await tx.insert(auditEvents).values({
      actorUserId: Number.isFinite(actorUserId) ? actorUserId : null,
      authorityScope,
      action: 'missed_checkout_h_plus_1_submitted',
      entityType: 'attendance_record',
      entityId: String(target.recordId),
      requestId: crypto.randomUUID(),
      safeChanges: {
        participantUserId: input.participantUserId,
        workDate: target.workDate,
        recoveredOn: today,
        previousStatus: target.recordStatus,
        nextStatus: 'completed',
        checkoutOutsideRadius,
      },
    });

    return {
      participant_user_id: String(input.participantUserId),
      work_date: target.workDate,
      recovered_on: today,
      status: 'completed' as const,
      check_out_at: checkOutAt,
      checkout_outside_radius: checkoutOutsideRadius,
    };
  });
}
