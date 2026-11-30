import { and, desc, eq, gte, inArray, isNull, lte, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import {
  absenseRequestInSigmaPresensi as absenceRequests,
  attendanceRecordsInSigmaPresensi as attendanceRecords,
  locationInSigmaPresensi as locations,
  pesertaInSigmaPresensi as peserta,
  placementsInSigmaPresensi as placements,
  shiftsInSigmaPresensi as shifts,
  usersInSigmaPresensi as users,
  workSessionsInSigmaPresensi as workSessions,
} from '../db/schema/schema.js';
import { isShiftOperatingOnDate, normalizeShiftDays, type ActiveShiftInfo } from '../models/StaffScheduleModel.js';
import { jakartaToday } from './accountCredentials.js';
import { buildShiftPolicySnapshot } from './AttendancePolicy.service.js';

export type EnsureTodayWorkSessionsResult = {
  workDate: string;
  activeShiftId: string | null;
  createdSessions: number;
  createdRecords: number;
  syncedSessions: number;
  skippedReason: 'NO_ACTIVE_SHIFT' | 'NON_OPERATING_DAY' | 'NO_ELIGIBLE_PARTICIPANTS' | null;
};

export type CloseExpiredWorkSessionsResult = {
  workDate: string;
  closedAbsentCount: number;
  closedLeaveCount: number;
};

export type WorkSessionJobOptions = {
  participantUserIds?: number[];
};

export type DailyAttendanceCycleResult = {
  ensured: EnsureTodayWorkSessionsResult;
  closed: CloseExpiredWorkSessionsResult;
};

export function normalizeClockTime(value: string): string {
  return value.length === 5 ? `${value}:00` : value.slice(0, 8);
}

export function buildJakartaUtcTimestamp(workDate: string, timeValue: string, extraMinutes = 0): string {
  const base = new Date(`${workDate}T${normalizeClockTime(timeValue)}+07:00`);
  if (Number.isNaN(base.getTime())) return new Date().toISOString();
  return new Date(base.getTime() + extraMinutes * 60_000).toISOString();
}

/**
 * Generates planned work_sessions and not_started attendance_records for today
 * using the single active shift as the source of truth. Never backfills past dates.
 */
export async function ensureTodayWorkSessions(
  now: Date = new Date(),
  options?: WorkSessionJobOptions,
): Promise<EnsureTodayWorkSessionsResult> {
  const today = jakartaToday(now);
  const scopedUserIds = options?.participantUserIds;
  if (scopedUserIds && scopedUserIds.length === 0) {
    return {
      workDate: today,
      activeShiftId: null,
      createdSessions: 0,
      createdRecords: 0,
      syncedSessions: 0,
      skippedReason: 'NO_ELIGIBLE_PARTICIPANTS',
    };
  }

  return db.transaction(async (tx) => {
    const activeShiftRows = await tx
      .select({
        shift_id: shifts.id,
        nama_shift: shifts.namaShift,
        start_shift: shifts.startShift,
        end_shift: shifts.endShift,
        hari: shifts.hari,
        late_tolerance_minutes: shifts.lateToleranceMinutes,
        allow_checkout_outside_radius: shifts.allowCheckoutOutsideRadius,
        shift_status: shifts.status,
        location_id: shifts.locationId,
        alamat: locations.alamat,
        radius_meters: locations.radiusMeters,
      })
      .from(shifts)
      .innerJoin(locations, eq(locations.id, shifts.locationId))
      .where(and(
        isNull(shifts.deletedAt),
        eq(shifts.status, 'Aktif'),
        isNull(locations.deletedAt),
        eq(locations.status, 'Aktif'),
      ))
      .orderBy(desc(shifts.updatedAt), desc(shifts.id))
      .for('share')
      .limit(1);

    const activeRow = activeShiftRows[0];
    if (!activeRow) {
      return {
        workDate: today,
        activeShiftId: null,
        createdSessions: 0,
        createdRecords: 0,
        syncedSessions: 0,
        skippedReason: 'NO_ACTIVE_SHIFT' as const,
      };
    }

    const activeShift: ActiveShiftInfo = {
      shift_id: String(activeRow.shift_id),
      nama_shift: activeRow.nama_shift,
      start_shift: activeRow.start_shift,
      end_shift: activeRow.end_shift,
      hari: normalizeShiftDays(activeRow.hari),
      late_tolerance_minutes: Number(activeRow.late_tolerance_minutes ?? 5),
      allow_checkout_outside_radius: Boolean(activeRow.allow_checkout_outside_radius ?? true),
      shift_status: 'Aktif',
      location_id: String(activeRow.location_id),
      alamat: activeRow.alamat,
      radius_meters: activeRow.radius_meters,
      is_open_today: isShiftOperatingOnDate(activeRow.hari, today),
      today_day: today,
    };

    if (!activeShift.is_open_today) {
      return {
        workDate: today,
        activeShiftId: activeShift.shift_id,
        createdSessions: 0,
        createdRecords: 0,
        syncedSessions: 0,
        skippedReason: 'NON_OPERATING_DAY' as const,
      };
    }

    const shiftIdNum = Number(activeShift.shift_id);
    const locationIdNum = Number(activeShift.location_id);
    const startAtUtc = buildJakartaUtcTimestamp(today, activeShift.start_shift);
    const endAtUtc = buildJakartaUtcTimestamp(today, activeShift.end_shift);
    const policySnapshot = buildShiftPolicySnapshot(activeShift);

    // Keep untouched planned/not_started sessions for today aligned if the active shift changed.
    const untouchedSessions = await tx
      .select({
        id: workSessions.id,
        shiftId: workSessions.shiftId,
        locationId: workSessions.locationId,
        startAtUtc: workSessions.startAtUtc,
        endAtUtc: workSessions.endAtUtc,
      })
      .from(workSessions)
      .innerJoin(attendanceRecords, eq(attendanceRecords.workSessionId, workSessions.id))
      .where(and(
        eq(workSessions.workDate, today),
        eq(workSessions.status, 'planned'),
        eq(attendanceRecords.status, 'not_started'),
        ...(scopedUserIds ? [inArray(workSessions.participantUserId, scopedUserIds)] : []),
      ));

    const staleSessionIds = untouchedSessions
      .filter((row) => (
        row.shiftId !== shiftIdNum
        || row.locationId !== locationIdNum
        || new Date(row.startAtUtc).getTime() !== new Date(startAtUtc).getTime()
        || new Date(row.endAtUtc).getTime() !== new Date(endAtUtc).getTime()
      ))
      .map((row) => row.id);

    let syncedSessions = 0;
    if (staleSessionIds.length > 0) {
      const updated = await tx
        .update(workSessions)
        .set({
          shiftId: shiftIdNum,
          locationId: locationIdNum,
          policySnapshot,
          startAtUtc,
          endAtUtc,
          updatedAt: sql`CURRENT_TIMESTAMP(6)`,
        })
        .where(inArray(workSessions.id, staleSessionIds))
        .returning({ id: workSessions.id });
      syncedSessions = updated.length;
    }

    const eligibleRows = await tx
      .selectDistinct({ userId: peserta.userId })
      .from(peserta)
      .innerJoin(users, eq(users.id, peserta.userId))
      .innerJoin(placements, eq(placements.participantUserId, peserta.userId))
      .where(and(
        eq(users.role, 'peserta'),
        eq(users.status, 'active'),
        isNull(users.deletedAt),
        isNull(peserta.deletedAt),
        isNull(placements.deletedAt),
        eq(placements.status, 'Aktif'),
        lte(peserta.mulaiPrakerin, today),
        gte(peserta.selesaiPrakerin, today),
        ...(scopedUserIds ? [inArray(peserta.userId, scopedUserIds)] : []),
      ));

    const eligibleIds = eligibleRows.map((row) => row.userId);
    if (eligibleIds.length === 0) {
      return {
        workDate: today,
        activeShiftId: activeShift.shift_id,
        createdSessions: 0,
        createdRecords: 0,
        syncedSessions,
        skippedReason: 'NO_ELIGIBLE_PARTICIPANTS' as const,
      };
    }

    const approvedLeaves = await tx
      .select({ participantUserId: absenceRequests.participantUserId })
      .from(absenceRequests)
      .where(and(
        inArray(absenceRequests.participantUserId, eligibleIds),
        eq(absenceRequests.status, 'approved'),
        lte(absenceRequests.startDate, today),
        gte(absenceRequests.endDate, today),
      ));

    const onLeaveSet = new Set(approvedLeaves.map((item) => item.participantUserId));
    const targetUserIds = eligibleIds.filter((userId) => !onLeaveSet.has(userId));

    if (targetUserIds.length === 0) {
      return {
        workDate: today,
        activeShiftId: activeShift.shift_id,
        createdSessions: 0,
        createdRecords: 0,
        syncedSessions,
        skippedReason: null,
      };
    }

    const insertedSessions = await tx
      .insert(workSessions)
      .values(targetUserIds.map((participantUserId) => ({
        shiftId: shiftIdNum,
        participantUserId,
        policySnapshot,
        locationId: locationIdNum,
        workDate: today,
        startAtUtc,
        endAtUtc,
        timezone: 'Asia/Jakarta',
        status: 'planned',
      })))
      .onConflictDoNothing({ target: [workSessions.participantUserId, workSessions.workDate] })
      .returning({ id: workSessions.id });

    const plannedSessionsToday = await tx
      .select({ id: workSessions.id })
      .from(workSessions)
      .where(and(
        eq(workSessions.workDate, today),
        eq(workSessions.status, 'planned'),
        inArray(workSessions.participantUserId, targetUserIds),
      ));

    let createdRecords = 0;
    if (plannedSessionsToday.length > 0) {
      const insertedRecords = await tx
        .insert(attendanceRecords)
        .values(plannedSessionsToday.map((session) => ({
          workSessionId: session.id,
          status: 'not_started',
        })))
        .onConflictDoNothing({ target: attendanceRecords.workSessionId })
        .returning({ id: attendanceRecords.id });
      createdRecords = insertedRecords.length;
    }

    return {
      workDate: today,
      activeShiftId: activeShift.shift_id,
      createdSessions: insertedSessions.length,
      createdRecords,
      syncedSessions,
      skippedReason: null,
    };
  });
}

/**
 * Transitions expired uncompleted work_sessions (planned/not_started or in_progress without check-out)
 * into cancelled + absent (preserving check-in trail), or cancelled without absent when approved leave exists.
 */
export async function closeExpiredWorkSessions(
  now: Date = new Date(),
  options?: WorkSessionJobOptions,
): Promise<CloseExpiredWorkSessionsResult> {
  const today = jakartaToday(now);
  const nowIso = now.toISOString();
  const scopedUserIds = options?.participantUserIds;
  if (scopedUserIds && scopedUserIds.length === 0) {
    return { workDate: today, closedAbsentCount: 0, closedLeaveCount: 0 };
  }

  return db.transaction(async (tx) => {
    const expiredRows = await tx
      .select({
        sessionId: workSessions.id,
        recordId: attendanceRecords.id,
        participantUserId: workSessions.participantUserId,
        workDate: workSessions.workDate,
      })
      .from(workSessions)
      .innerJoin(attendanceRecords, eq(attendanceRecords.workSessionId, workSessions.id))
      .where(and(
        inArray(workSessions.status, ['planned', 'in_progress']),
        inArray(attendanceRecords.status, ['not_started', 'in_progress']),
        isNull(attendanceRecords.effectiveCheckOutAt),
        lte(workSessions.workDate, today),
        lte(workSessions.endAtUtc, nowIso),
        ...(scopedUserIds ? [inArray(workSessions.participantUserId, scopedUserIds)] : []),
      ));

    if (expiredRows.length === 0) {
      return { workDate: today, closedAbsentCount: 0, closedLeaveCount: 0 };
    }

    const participantIds = Array.from(new Set(expiredRows.map((row) => row.participantUserId)));
    const dates = expiredRows.map((row) => row.workDate).sort();
    const minDate = dates[0]!;
    const maxDate = dates[dates.length - 1]!;

    const approvedLeaves = await tx
      .select({
        participantUserId: absenceRequests.participantUserId,
        startDate: absenceRequests.startDate,
        endDate: absenceRequests.endDate,
      })
      .from(absenceRequests)
      .where(and(
        inArray(absenceRequests.participantUserId, participantIds),
        eq(absenceRequests.status, 'approved'),
        lte(absenceRequests.startDate, maxDate),
        gte(absenceRequests.endDate, minDate),
      ));

    const leaveSessionIds: number[] = [];
    const absentSessionIds: number[] = [];
    const absentRecordIds: number[] = [];

    for (const row of expiredRows) {
      const hasApprovedLeave = approvedLeaves.some((leave) => (
        leave.participantUserId === row.participantUserId
        && leave.startDate <= row.workDate
        && leave.endDate >= row.workDate
      ));
      if (hasApprovedLeave) {
        leaveSessionIds.push(row.sessionId);
      } else {
        absentSessionIds.push(row.sessionId);
        absentRecordIds.push(row.recordId);
      }
    }

    const allExpiredSessionIds = [...leaveSessionIds, ...absentSessionIds];
    if (allExpiredSessionIds.length > 0) {
      await tx
        .update(workSessions)
        .set({ status: 'cancelled', updatedAt: sql`CURRENT_TIMESTAMP(6)` })
        .where(inArray(workSessions.id, allExpiredSessionIds));
    }

    if (absentRecordIds.length > 0) {
      await tx
        .update(attendanceRecords)
        .set({
          status: 'absent',
          version: sql`${attendanceRecords.version} + 1`,
          updatedAt: sql`CURRENT_TIMESTAMP(6)`,
        })
        .where(inArray(attendanceRecords.id, absentRecordIds));
    }

    return {
      workDate: today,
      closedAbsentCount: absentRecordIds.length,
      closedLeaveCount: leaveSessionIds.length,
    };
  });
}

let inFlightCycle: Promise<DailyAttendanceCycleResult> | null = null;

export async function runDailyAttendanceCycle(now: Date = new Date()): Promise<DailyAttendanceCycleResult> {
  if (inFlightCycle) {
    return inFlightCycle;
  }

  inFlightCycle = (async () => {
    const ensured = await ensureTodayWorkSessions(now);
    const closed = await closeExpiredWorkSessions(now);
    return { ensured, closed };
  })().finally(() => {
    inFlightCycle = null;
  });

  return inFlightCycle;
}

export function startDailyWorkSessionScheduler(intervalMs = 15 * 60 * 1000): () => void {
  const executeCycle = () => {
    void runDailyAttendanceCycle().catch((error) => {
      console.error('[daily-work-session] Failed running daily attendance cycle:', error);
    });
  };

  executeCycle();
  const timer = setInterval(executeCycle, intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}
