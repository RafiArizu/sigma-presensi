import { and, desc, eq, gte, inArray, isNull, lte, notExists, sql } from 'drizzle-orm';
import { cleanupExpiredLogFiles, logServerError } from '../adapters/activityLogger.js';
import { db } from '../db/client.js';
import {
  absenseRequestInSigmaPresensi as absenceRequests,
  attendanceInSigmaPresensi as attendance,
  attendanceRecordsInSigmaPresensi as attendanceRecords,
  correctionRequestInSigmaPresensi as correctionRequests,
  locationInSigmaPresensi as locations,
  pesertaInSigmaPresensi as peserta,
  placementsInSigmaPresensi as placements,
  shiftsInSigmaPresensi as shifts,
  usersInSigmaPresensi as users,
  verificationInSigmaPresensi as verification,
  workSessionsInSigmaPresensi as workSessions,
} from '../db/schema/schema.js';
import {
  isShiftOperatingOnDate,
  normalizeShiftDays,
  resolveLateToleranceParts,
  type ActiveShiftInfo,
} from '../models/StaffScheduleModel.js';
import { jakartaToday } from './accountCredentials.js';
import { buildShiftPolicySnapshot } from './AttendancePolicy.service.js';
import { cleanupExpiredAttendancePhotos } from './PhotoRetention.service.js';

const MISSED_OPERATING_LOOKBACK_DAYS = 14;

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
  caughtUp: {
    datesProcessed: number;
    createdSessions: number;
    createdRecords: number;
  };
  closed: CloseExpiredWorkSessionsResult;
};

type ActiveShiftQueryTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function shiftIsoDateString(isoDate: string, deltaDays: number): string {
  const [yearStr, monthStr, dayStr] = isoDate.split('-');
  const date = new Date(Date.UTC(Number(yearStr), Number(monthStr) - 1, Number(dayStr) + deltaDays));
  return date.toISOString().slice(0, 10);
}

function buildEndOfJakartaDayUtc(workDate: string): string {
  const parsed = new Date(`${workDate}T23:59:59.999+07:00`);
  return Number.isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
}

async function loadActiveShiftForDate(tx: ActiveShiftQueryTx, targetDate: string): Promise<ActiveShiftInfo | null> {
  const activeShiftRows = await tx
    .select({
      shift_id: shifts.id,
      nama_shift: shifts.namaShift,
      check_in_open_time: shifts.checkInOpenTime,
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
  if (!activeRow) return null;

  const tolerance = resolveLateToleranceParts({
    lateToleranceMinutes: Number(activeRow.late_tolerance_minutes ?? 5),
  });

  return {
    shift_id: String(activeRow.shift_id),
    nama_shift: activeRow.nama_shift,
    check_in_open_time: activeRow.check_in_open_time ?? activeRow.start_shift,
    start_shift: activeRow.start_shift,
    end_shift: activeRow.end_shift,
    hari: normalizeShiftDays(activeRow.hari),
    late_tolerance_hours: tolerance.lateToleranceHours,
    late_tolerance_minute: tolerance.lateToleranceMinute,
    late_tolerance_minutes: tolerance.lateToleranceMinutes,
    allow_checkout_outside_radius: Boolean(activeRow.allow_checkout_outside_radius ?? true),
    shift_status: 'Aktif',
    location_id: String(activeRow.location_id),
    alamat: activeRow.alamat,
    radius_meters: activeRow.radius_meters,
    is_open_today: isShiftOperatingOnDate(activeRow.hari, targetDate),
    today_day: targetDate,
  };
}

async function clearUntouchedTodaySessionsTx(
  tx: ActiveShiftQueryTx,
  targetDate: string,
  scopedUserIds?: number[],
): Promise<number> {
  const candidates = await tx
    .select({
      sessionId: workSessions.id,
      recordId: attendanceRecords.id,
    })
    .from(workSessions)
    .innerJoin(attendanceRecords, eq(attendanceRecords.workSessionId, workSessions.id))
    .where(and(
      eq(workSessions.workDate, targetDate),
      eq(workSessions.status, 'planned'),
      eq(attendanceRecords.status, 'not_started'),
      isNull(attendanceRecords.effectiveCheckInAt),
      isNull(attendanceRecords.effectiveCheckOutAt),
      notExists(tx.select({ id: attendance.id }).from(attendance).where(eq(attendance.attendanceRecordId, attendanceRecords.id))),
      notExists(tx.select({ id: verification.id }).from(verification).where(eq(verification.workSessionId, workSessions.id))),
      notExists(tx.select({ id: correctionRequests.id }).from(correctionRequests).where(eq(correctionRequests.workSessionId, workSessions.id))),
      ...(scopedUserIds ? [inArray(workSessions.participantUserId, scopedUserIds)] : []),
    ));

  if (candidates.length === 0) return 0;
  const sessionIds = candidates.map((row) => row.sessionId);
  const recordIds = candidates.map((row) => row.recordId);
  await tx.delete(attendanceRecords).where(inArray(attendanceRecords.id, recordIds));
  await tx.delete(workSessions).where(inArray(workSessions.id, sessionIds));
  return sessionIds.length;
}

async function ensureWorkSessionsForDateTx(
  tx: ActiveShiftQueryTx,
  activeShift: ActiveShiftInfo,
  targetDate: string,
  options: {
    now: Date;
    scopedUserIds?: number[];
    syncUntouchedSessions: boolean;
    enforceCreationCutoff: boolean;
  },
): Promise<{
  createdSessions: number;
  createdRecords: number;
  syncedSessions: number;
  hasEligibleParticipants: boolean;
}> {
  const shiftIdNum = Number(activeShift.shift_id);
  const locationIdNum = Number(activeShift.location_id);
  const startAtUtc = buildJakartaUtcTimestamp(targetDate, activeShift.start_shift);
  const endAtUtc = buildJakartaUtcTimestamp(targetDate, activeShift.end_shift);
  const policySnapshot = buildShiftPolicySnapshot(activeShift);
  const policyJson = JSON.stringify(policySnapshot);
  const startMs = new Date(startAtUtc).getTime();
  const endMs = new Date(endAtUtc).getTime();
  const shiftStillOpen = endMs > options.now.getTime();
  const { scopedUserIds } = options;

  const endOfTargetDayUtc = buildEndOfJakartaDayUtc(targetDate);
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
      lte(peserta.mulaiPrakerin, targetDate),
      gte(peserta.selesaiPrakerin, targetDate),
      ...(options.enforceCreationCutoff
        ? [lte(peserta.createdAt, endOfTargetDayUtc), lte(placements.createdAt, endOfTargetDayUtc)]
        : []),
      ...(scopedUserIds ? [inArray(peserta.userId, scopedUserIds)] : []),
    ));

  const eligibleIds = eligibleRows.map((row) => row.userId);
  const eligibleIdSet = new Set(eligibleIds);

  const existingLeaves = options.syncUntouchedSessions || eligibleIds.length > 0
    ? await tx
        .select({ participantUserId: absenceRequests.participantUserId })
        .from(absenceRequests)
        .where(and(
          ...(scopedUserIds ? [inArray(absenceRequests.participantUserId, scopedUserIds)] : []),
          eq(absenceRequests.status, 'approved'),
          lte(absenceRequests.startDate, targetDate),
          gte(absenceRequests.endDate, targetDate),
        ))
    : [];
  const onLeaveSet = new Set(existingLeaves.map((item) => item.participantUserId));

  let syncedSessions = 0;
  if (options.syncUntouchedSessions) {
    // Keep active/open or prematurely closed sessions for today aligned with the active shift & location SSOT.
    const existingSessions = await tx
      .select({
        id: workSessions.id,
        participantUserId: workSessions.participantUserId,
        wsStatus: workSessions.status,
        shiftId: workSessions.shiftId,
        locationId: workSessions.locationId,
        policySnapshot: workSessions.policySnapshot,
        startAtUtc: workSessions.startAtUtc,
        endAtUtc: workSessions.endAtUtc,
        recordId: attendanceRecords.id,
        recordStatus: attendanceRecords.status,
        effectiveCheckInAt: attendanceRecords.effectiveCheckInAt,
        effectiveCheckOutAt: attendanceRecords.effectiveCheckOutAt,
      })
      .from(workSessions)
      .leftJoin(attendanceRecords, eq(attendanceRecords.workSessionId, workSessions.id))
      .where(and(
        eq(workSessions.workDate, targetDate),
        ...(scopedUserIds ? [inArray(workSessions.participantUserId, scopedUserIds)] : []),
      ));

    const sessionIdsToSyncMeta: number[] = [];
    const reopenToPlannedSessionIds: number[] = [];
    const reopenToPlannedRecordIds: number[] = [];
    const reopenToInProgressSessionIds: number[] = [];
    const reopenToInProgressRecordIds: number[] = [];

    for (const row of existingSessions) {
      if (row.wsStatus === 'completed' || row.recordStatus === 'completed' || row.effectiveCheckOutAt) {
        continue;
      }

      const scheduleChanged = (
        row.shiftId !== shiftIdNum
        || new Date(row.startAtUtc).getTime() !== startMs
        || new Date(row.endAtUtc).getTime() !== endMs
      );
      const metadataChanged = (
        scheduleChanged
        || row.locationId !== locationIdNum
        || JSON.stringify(row.policySnapshot) !== policyJson
      );
      const hasApprovedLeave = onLeaveSet.has(row.participantUserId);

      if (
        !hasApprovedLeave
        && row.wsStatus === 'planned'
        && (row.recordStatus === 'not_started' || row.recordStatus === null)
        && !row.effectiveCheckInAt
      ) {
        if (metadataChanged) sessionIdsToSyncMeta.push(row.id);
        continue;
      }

      if (row.wsStatus === 'in_progress' && row.recordStatus === 'in_progress') {
        if (metadataChanged) sessionIdsToSyncMeta.push(row.id);
        continue;
      }

      if (
        !hasApprovedLeave
        && shiftStillOpen
        && eligibleIdSet.has(row.participantUserId)
        && scheduleChanged
        && row.wsStatus === 'cancelled'
      ) {
        if (!row.effectiveCheckInAt && (row.recordStatus === 'absent' || row.recordStatus === 'not_started' || row.recordStatus === null)) {
          reopenToPlannedSessionIds.push(row.id);
          if (row.recordId && row.recordStatus !== 'not_started') {
            reopenToPlannedRecordIds.push(row.recordId);
          }
        } else if (row.effectiveCheckInAt && (row.recordStatus === 'absent' || row.recordStatus === 'in_progress')) {
          reopenToInProgressSessionIds.push(row.id);
          if (row.recordId && row.recordStatus !== 'in_progress') {
            reopenToInProgressRecordIds.push(row.recordId);
          }
        }
      }
    }

    if (sessionIdsToSyncMeta.length > 0) {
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
        .where(inArray(workSessions.id, sessionIdsToSyncMeta))
        .returning({ id: workSessions.id });
      syncedSessions += updated.length;
    }

    if (reopenToPlannedSessionIds.length > 0) {
      const reopened = await tx
        .update(workSessions)
        .set({
          shiftId: shiftIdNum,
          locationId: locationIdNum,
          policySnapshot,
          startAtUtc,
          endAtUtc,
          status: 'planned',
          updatedAt: sql`CURRENT_TIMESTAMP(6)`,
        })
        .where(inArray(workSessions.id, reopenToPlannedSessionIds))
        .returning({ id: workSessions.id });
      syncedSessions += reopened.length;
    }

    if (reopenToPlannedRecordIds.length > 0) {
      await tx
        .update(attendanceRecords)
        .set({
          status: 'not_started',
          version: sql`${attendanceRecords.version} + 1`,
          updatedAt: sql`CURRENT_TIMESTAMP(6)`,
        })
        .where(inArray(attendanceRecords.id, reopenToPlannedRecordIds));
    }

    if (reopenToInProgressSessionIds.length > 0) {
      const reopened = await tx
        .update(workSessions)
        .set({
          shiftId: shiftIdNum,
          locationId: locationIdNum,
          policySnapshot,
          startAtUtc,
          endAtUtc,
          status: 'in_progress',
          updatedAt: sql`CURRENT_TIMESTAMP(6)`,
        })
        .where(inArray(workSessions.id, reopenToInProgressSessionIds))
        .returning({ id: workSessions.id });
      syncedSessions += reopened.length;
    }

    if (reopenToInProgressRecordIds.length > 0) {
      await tx
        .update(attendanceRecords)
        .set({
          status: 'in_progress',
          version: sql`${attendanceRecords.version} + 1`,
          updatedAt: sql`CURRENT_TIMESTAMP(6)`,
        })
        .where(inArray(attendanceRecords.id, reopenToInProgressRecordIds));
    }
  }

  if (eligibleIds.length === 0) {
    return { createdSessions: 0, createdRecords: 0, syncedSessions, hasEligibleParticipants: false };
  }

  const targetUserIds = eligibleIds.filter((userId) => !onLeaveSet.has(userId));
  if (targetUserIds.length === 0) {
    return { createdSessions: 0, createdRecords: 0, syncedSessions, hasEligibleParticipants: true };
  }

  const insertedSessions = await tx
    .insert(workSessions)
    .values(targetUserIds.map((participantUserId) => ({
      shiftId: shiftIdNum,
      participantUserId,
      policySnapshot,
      locationId: locationIdNum,
      workDate: targetDate,
      startAtUtc,
      endAtUtc,
      timezone: 'Asia/Jakarta',
      status: 'planned',
    })))
    .onConflictDoNothing({ target: [workSessions.participantUserId, workSessions.workDate] })
    .returning({ id: workSessions.id });

  const plannedSessions = await tx
    .select({ id: workSessions.id })
    .from(workSessions)
    .where(and(
      eq(workSessions.workDate, targetDate),
      eq(workSessions.status, 'planned'),
      inArray(workSessions.participantUserId, targetUserIds),
    ));

  let createdRecords = 0;
  if (plannedSessions.length > 0) {
    const insertedRecords = await tx
      .insert(attendanceRecords)
      .values(plannedSessions.map((session) => ({
        workSessionId: session.id,
        status: 'not_started',
      })))
      .onConflictDoNothing({ target: attendanceRecords.workSessionId })
      .returning({ id: attendanceRecords.id });
    createdRecords = insertedRecords.length;
  }

  return {
    createdSessions: insertedSessions.length,
    createdRecords,
    syncedSessions,
    hasEligibleParticipants: true,
  };
}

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
    const activeShift = await loadActiveShiftForDate(tx, today);
    if (!activeShift) {
      await clearUntouchedTodaySessionsTx(tx, today, scopedUserIds);
      return {
        workDate: today,
        activeShiftId: null,
        createdSessions: 0,
        createdRecords: 0,
        syncedSessions: 0,
        skippedReason: 'NO_ACTIVE_SHIFT' as const,
      };
    }

    if (!activeShift.is_open_today) {
      await clearUntouchedTodaySessionsTx(tx, today, scopedUserIds);
      return {
        workDate: today,
        activeShiftId: activeShift.shift_id,
        createdSessions: 0,
        createdRecords: 0,
        syncedSessions: 0,
        skippedReason: 'NON_OPERATING_DAY' as const,
      };
    }

    const result = await ensureWorkSessionsForDateTx(tx, activeShift, today, {
      now,
      scopedUserIds,
      syncUntouchedSessions: true,
      enforceCreationCutoff: false,
    });

    if (!result.hasEligibleParticipants) {
      return {
        workDate: today,
        activeShiftId: activeShift.shift_id,
        createdSessions: 0,
        createdRecords: 0,
        syncedSessions: result.syncedSessions,
        skippedReason: 'NO_ELIGIBLE_PARTICIPANTS' as const,
      };
    }

    return {
      workDate: today,
      activeShiftId: activeShift.shift_id,
      createdSessions: result.createdSessions,
      createdRecords: result.createdRecords,
      syncedSessions: result.syncedSessions,
      skippedReason: null,
    };
  });
}

/**
 * Catches up missed operating days (e.g., Saturday when the server was offline)
 * within the active shift's existing session history window without backfilling pre-history dates.
 */
export async function ensureMissedOperatingWorkSessions(
  now: Date = new Date(),
  options?: WorkSessionJobOptions,
): Promise<{ datesProcessed: number; createdSessions: number; createdRecords: number }> {
  const today = jakartaToday(now);
  const yesterday = shiftIsoDateString(today, -1);
  const lookbackStart = shiftIsoDateString(today, -MISSED_OPERATING_LOOKBACK_DAYS);
  const scopedUserIds = options?.participantUserIds;
  if (scopedUserIds && scopedUserIds.length === 0) {
    return { datesProcessed: 0, createdSessions: 0, createdRecords: 0 };
  }

  return db.transaction(async (tx) => {
    const activeShift = await loadActiveShiftForDate(tx, today);
    if (!activeShift) {
      return { datesProcessed: 0, createdSessions: 0, createdRecords: 0 };
    }

    const shiftIdNum = Number(activeShift.shift_id);
    const earliestSessionRows = await tx
      .select({ earliestDate: sql<string | null>`min(${workSessions.workDate})::text` })
      .from(workSessions)
      .where(and(
        eq(workSessions.shiftId, shiftIdNum),
        gte(workSessions.workDate, lookbackStart),
        lte(workSessions.workDate, yesterday),
        ...(scopedUserIds ? [inArray(workSessions.participantUserId, scopedUserIds)] : []),
      ));

    const anchorDate = earliestSessionRows[0]?.earliestDate ?? null;
    if (!anchorDate || anchorDate >= yesterday) {
      return { datesProcessed: 0, createdSessions: 0, createdRecords: 0 };
    }

    let datesProcessed = 0;
    let createdSessions = 0;
    let createdRecords = 0;

    for (let cursor = shiftIsoDateString(anchorDate, 1); cursor <= yesterday; cursor = shiftIsoDateString(cursor, 1)) {
      if (!isShiftOperatingOnDate(activeShift.hari, cursor)) continue;
      const result = await ensureWorkSessionsForDateTx(tx, activeShift, cursor, {
        now,
        scopedUserIds,
        syncUntouchedSessions: false,
        enforceCreationCutoff: true,
      });
      datesProcessed += 1;
      createdSessions += result.createdSessions;
      createdRecords += result.createdRecords;
    }

    return { datesProcessed, createdSessions, createdRecords };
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
let rerunRequested = false;

async function executeCycle(now: Date): Promise<DailyAttendanceCycleResult> {
  const ensured = await ensureTodayWorkSessions(now);
  const caughtUp = await ensureMissedOperatingWorkSessions(now);
  const closed = await closeExpiredWorkSessions(now);
  return { ensured, caughtUp, closed };
}

export async function runDailyAttendanceCycle(now: Date = new Date()): Promise<DailyAttendanceCycleResult> {
  if (inFlightCycle) {
    rerunRequested = true;
    const latest = await inFlightCycle;
    if (rerunRequested) {
      return runDailyAttendanceCycle(new Date());
    }
    return latest;
  }

  rerunRequested = false;
  inFlightCycle = executeCycle(now).finally(() => {
    inFlightCycle = null;
  });

  const result = await inFlightCycle;
  if (rerunRequested) {
    rerunRequested = false;
    return runDailyAttendanceCycle(new Date());
  }
  return result;
}

export function startDailyWorkSessionScheduler(intervalMs = 15 * 60 * 1000): () => void {
  const executeCycle = () => {
    void runDailyAttendanceCycle().catch((error) => {
      logServerError(error, { scope: 'scheduler:daily-work-session' });
      console.error('[daily-work-session] Failed running daily attendance cycle:', error);
    });
    void cleanupExpiredAttendancePhotos().catch((error) => {
      logServerError(error, { scope: 'scheduler:photo-retention' });
      console.error('[photo-retention] Failed cleaning up expired attendance photos:', error);
    });
    void cleanupExpiredLogFiles().catch((error) => {
      logServerError(error, { scope: 'scheduler:log-retention' });
    });
  };

  executeCycle();
  const timer = setInterval(executeCycle, intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}
