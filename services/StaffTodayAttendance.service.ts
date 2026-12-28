import { and, eq, gte, inArray, isNull, lte, sql } from 'drizzle-orm';
import { logActivity, type ActivityLogInput } from '../adapters/activityLogger.js';
import { db } from '../db/client.js';
import {
  absenseDecisionsInSigmaPresensi as absenceDecisions,
  absenseRequestInSigmaPresensi as absenceRequests,
  attendanceInSigmaPresensi as attendance,
  attendanceRecordsInSigmaPresensi as attendanceRecords,
  locationInSigmaPresensi as locations,
  pesertaInSigmaPresensi as peserta,
  placementsInSigmaPresensi as placements,
  shiftsInSigmaPresensi as shifts,
  usersInSigmaPresensi as users,
  workSessionsInSigmaPresensi as workSessions,
} from '../db/schema/schema.js';
import { buildShiftPolicySnapshot, validateLateCheckInReason } from './AttendancePolicy.service.js';
import { jakartaToday } from './accountCredentials.js';
import { StaffScheduleModel } from '../models/StaffScheduleModel.js';
import { buildJakartaUtcTimestamp } from './DailyWorkSession.service.js';

export type ManagedAttendanceMode = 'check_in' | 'check_out';
export type ManagedTodayStatusInput = 'hadir' | 'hadir_telat' | 'izin' | 'tidak_hadir';
export type ManagedCheckoutLocation = 'in_office' | 'outside_office';

export type UpdateTodayAttendanceInput = {
  staffUserId: string;
  participantUserId: number;
  attendanceMode?: ManagedAttendanceMode;
  workDate?: string;
  status?: ManagedTodayStatusInput;
  lateMinutes?: number;
  reason?: string;
  leaveType?: 'Izin' | 'Sakit';
  checkoutLocation?: ManagedCheckoutLocation;
};

export async function updateParticipantTodayAttendance(input: UpdateTodayAttendanceInput) {
  const mode: ManagedAttendanceMode = input.attendanceMode ?? 'check_in';
  const today = jakartaToday();
  const targetDate = input.workDate?.trim() || today;
  const isToday = targetDate === today;
  const staffIdNum = Number(input.staffUserId);
  const participantIdNum = input.participantUserId;

  if (targetDate > today) {
    throw Object.assign(new Error('FUTURE_DATE_NOT_ALLOWED'), {
      code: 'FUTURE_DATE_NOT_ALLOWED',
      message: 'Tidak dapat mengelola presensi untuk tanggal yang akan datang.',
    });
  }

  if (mode === 'check_in') {
    if (!input.status) {
      throw Object.assign(new Error('INVALID_ATTENDANCE_UPDATE'), { code: 'INVALID_ATTENDANCE_UPDATE' });
    }
    if (input.status === 'hadir_telat') {
      const minutes = Number(input.lateMinutes ?? 0);
      if (!Number.isInteger(minutes) || minutes < 1 || minutes > 720) {
        throw Object.assign(new Error('INVALID_LATE_MINUTES'), { code: 'INVALID_LATE_MINUTES' });
      }
      const reasonValidation = validateLateCheckInReason(true, input.reason);
      if (!reasonValidation.valid) {
        throw Object.assign(new Error(reasonValidation.code), { code: reasonValidation.code });
      }
    }
  } else if (input.checkoutLocation !== 'in_office' && input.checkoutLocation !== 'outside_office') {
    throw Object.assign(new Error('INVALID_CHECKOUT_LOCATION'), { code: 'INVALID_CHECKOUT_LOCATION' });
  }

  const activeShift = await StaffScheduleModel.findActiveShift();
  const fallbackShift = activeShift ?? await db
    .select({
      shift_id: shifts.id,
      nama_shift: shifts.namaShift,
      check_in_open_time: shifts.checkInOpenTime,
      start_shift: shifts.startShift,
      end_shift: shifts.endShift,
      hari: shifts.hari,
      late_tolerance_minutes: shifts.lateToleranceMinutes,
      allow_checkout_outside_radius: shifts.allowCheckoutOutsideRadius,
      location_id: shifts.locationId,
      radius_meters: locations.radiusMeters,
    })
    .from(shifts)
    .innerJoin(locations, eq(locations.id, shifts.locationId))
    .where(and(isNull(shifts.deletedAt), isNull(locations.deletedAt)))
    .limit(1)
    .then((rows) => (rows[0]
      ? {
          shift_id: String(rows[0].shift_id),
          nama_shift: rows[0].nama_shift,
          check_in_open_time: rows[0].check_in_open_time ?? rows[0].start_shift,
          start_shift: rows[0].start_shift,
          end_shift: rows[0].end_shift,
          hari: rows[0].hari as never,
          late_tolerance_minutes: rows[0].late_tolerance_minutes,
          allow_checkout_outside_radius: rows[0].allow_checkout_outside_radius,
          location_id: String(rows[0].location_id),
          radius_meters: rows[0].radius_meters,
        }
      : null));

  if (!fallbackShift) {
    throw Object.assign(new Error('ACTIVE_SHIFT_REQUIRED'), { code: 'ACTIVE_SHIFT_REQUIRED' });
  }

  let pendingAudit: ActivityLogInput | null = null;
  const updatedResult = await db.transaction(async (tx) => {
    const participantRows = await tx
      .select({ userId: peserta.userId })
      .from(peserta)
      .innerJoin(users, eq(users.id, peserta.userId))
      .innerJoin(placements, eq(placements.participantUserId, peserta.userId))
      .where(and(
        eq(peserta.userId, participantIdNum),
        eq(users.role, 'peserta'),
        ...(isToday ? [eq(users.status, 'active'), eq(placements.status, 'Aktif')] : []),
        isNull(users.deletedAt),
        isNull(peserta.deletedAt),
        isNull(placements.deletedAt),
        lte(peserta.mulaiPrakerin, targetDate),
        gte(peserta.selesaiPrakerin, targetDate),
      ))
      .limit(1);

    if (!participantRows[0]) {
      return null;
    }

    const existingSessions = await tx
      .select({
        id: workSessions.id,
        status: workSessions.status,
      })
      .from(workSessions)
      .where(and(eq(workSessions.participantUserId, participantIdNum), eq(workSessions.workDate, targetDate)))
      .limit(1);

    let sessionId = existingSessions[0]?.id;
    if (!sessionId) {
      if (mode === 'check_out') {
        throw Object.assign(new Error('CHECKIN_REQUIRED_FOR_CHECKOUT'), { code: 'CHECKIN_REQUIRED_FOR_CHECKOUT' });
      }
      const inserted = await tx
        .insert(workSessions)
        .values({
          shiftId: Number(fallbackShift.shift_id),
          participantUserId: participantIdNum,
          policySnapshot: buildShiftPolicySnapshot(fallbackShift),
          locationId: Number(fallbackShift.location_id),
          workDate: targetDate,
          startAtUtc: buildJakartaUtcTimestamp(targetDate, fallbackShift.start_shift),
          endAtUtc: buildJakartaUtcTimestamp(targetDate, fallbackShift.end_shift),
          timezone: 'Asia/Jakarta',
          status: input.status === 'hadir' || input.status === 'hadir_telat' ? 'in_progress' : 'cancelled',
        })
        .returning({ id: workSessions.id });
      sessionId = inserted[0]?.id;
    }

    if (!sessionId) {
      throw new Error('WORK_SESSION_UPSERT_FAILED');
    }

    const existingRecords = await tx
      .select({
        id: attendanceRecords.id,
        status: attendanceRecords.status,
        effectiveCheckInAt: attendanceRecords.effectiveCheckInAt,
        effectiveCheckOutAt: attendanceRecords.effectiveCheckOutAt,
      })
      .from(attendanceRecords)
      .where(eq(attendanceRecords.workSessionId, sessionId))
      .limit(1);

    let recordId = existingRecords[0]?.id;
    const previousStatus = existingRecords[0]?.status ?? 'not_started';
    const existingCheckOutAt = existingRecords[0]?.effectiveCheckOutAt ?? null;
    const existingCheckInAt = existingRecords[0]?.effectiveCheckInAt ?? null;

    if (!recordId) {
      const insertedRecord = await tx
        .insert(attendanceRecords)
        .values({ workSessionId: sessionId, status: 'not_started' })
        .returning({ id: attendanceRecords.id });
      recordId = insertedRecord[0]?.id;
    }

    if (!recordId) {
      throw new Error('ATTENDANCE_RECORD_UPSERT_FAILED');
    }

    const trimmedReason = typeof input.reason === 'string' ? input.reason.trim() : '';

    const sessionMetadataSync = activeShift
      ? {
          shiftId: Number(activeShift.shift_id),
          locationId: Number(activeShift.location_id),
          policySnapshot: buildShiftPolicySnapshot(activeShift),
          startAtUtc: buildJakartaUtcTimestamp(targetDate, activeShift.start_shift),
          endAtUtc: buildJakartaUtcTimestamp(targetDate, activeShift.end_shift),
        }
      : {};

    if (mode === 'check_out') {
      const hasCheckIn = previousStatus === 'in_progress' || previousStatus === 'completed' || Boolean(existingCheckInAt);
      if (!hasCheckIn) {
        throw Object.assign(new Error('CHECKIN_REQUIRED_FOR_CHECKOUT'), { code: 'CHECKIN_REQUIRED_FOR_CHECKOUT' });
      }

      const checkoutOutsideRadius = input.checkoutLocation === 'outside_office';
      const checkOutAt = existingCheckOutAt ?? (isToday
        ? new Date().toISOString()
        : buildJakartaUtcTimestamp(targetDate, fallbackShift.end_shift));

      await tx
        .update(workSessions)
        .set({ ...sessionMetadataSync, status: 'completed', updatedAt: sql`CURRENT_TIMESTAMP(6)` })
        .where(eq(workSessions.id, sessionId));

      await tx
        .update(attendanceRecords)
        .set({
          status: 'completed',
          effectiveCheckOutAt: checkOutAt,
          checkoutOutsideRadius,
          version: sql`${attendanceRecords.version} + 1`,
          updatedAt: sql`CURRENT_TIMESTAMP(6)`,
        })
        .where(eq(attendanceRecords.id, recordId));
    } else if (input.status === 'hadir' || input.status === 'hadir_telat') {
      const isLate = input.status === 'hadir_telat';
      const lateMinutes = isLate ? Number(input.lateMinutes) : 0;
      const lateSeconds = lateMinutes * 60;
      const lateReason = isLate ? trimmedReason : null;
      const nextRecordStatus = existingCheckOutAt ? 'completed' : 'in_progress';
      const checkInAt = isLate
        ? buildJakartaUtcTimestamp(targetDate, fallbackShift.start_shift, lateMinutes)
        : existingCheckInAt ?? (isToday
            ? new Date().toISOString()
            : buildJakartaUtcTimestamp(targetDate, fallbackShift.start_shift));

      await tx
        .update(workSessions)
        .set({ ...sessionMetadataSync, status: nextRecordStatus, updatedAt: sql`CURRENT_TIMESTAMP(6)` })
        .where(eq(workSessions.id, sessionId));

      await tx
        .update(attendanceRecords)
        .set({
          status: nextRecordStatus,
          effectiveCheckInAt: checkInAt,
          isLate,
          lateMinutes,
          lateSeconds,
          lateReason,
          version: sql`${attendanceRecords.version} + 1`,
          updatedAt: sql`CURRENT_TIMESTAMP(6)`,
        })
        .where(eq(attendanceRecords.id, recordId));

      const overlappingLeaves = await tx
        .select({ id: absenceRequests.id, version: absenceRequests.version, startDate: absenceRequests.startDate, endDate: absenceRequests.endDate })
        .from(absenceRequests)
        .where(and(
          eq(absenceRequests.participantUserId, participantIdNum),
          inArray(absenceRequests.status, ['approved', 'pending']),
          lte(absenceRequests.startDate, targetDate),
          gte(absenceRequests.endDate, targetDate),
        ));

      for (const leave of overlappingLeaves) {
        if (leave.startDate === targetDate && leave.endDate === targetDate) {
          await tx
            .update(absenceRequests)
            .set({ status: 'cancelled', version: leave.version + 1, updatedAt: sql`CURRENT_TIMESTAMP(6)` })
            .where(eq(absenceRequests.id, leave.id));
        }
      }
    } else if (input.status === 'izin') {
      const leaveType = input.leaveType ?? 'Izin';
      const leaveReason = trimmedReason || 'Dicatat oleh Staff Presensi';

      await tx.delete(attendance).where(eq(attendance.attendanceRecordId, recordId));

      await tx
        .update(workSessions)
        .set({ status: 'cancelled', updatedAt: sql`CURRENT_TIMESTAMP(6)` })
        .where(eq(workSessions.id, sessionId));

      await tx
        .update(attendanceRecords)
        .set({
          status: 'not_started',
          effectiveCheckInAt: null,
          effectiveCheckOutAt: null,
          isLate: false,
          lateMinutes: 0,
          lateSeconds: 0,
          lateReason: null,
          checkoutOutsideRadius: false,
          version: sql`${attendanceRecords.version} + 1`,
          updatedAt: sql`CURRENT_TIMESTAMP(6)`,
        })
        .where(eq(attendanceRecords.id, recordId));

      const todayLeaves = await tx
        .select({ id: absenceRequests.id, version: absenceRequests.version })
        .from(absenceRequests)
        .where(and(
          eq(absenceRequests.participantUserId, participantIdNum),
          eq(absenceRequests.startDate, targetDate),
          eq(absenceRequests.endDate, targetDate),
          inArray(absenceRequests.status, ['approved', 'pending']),
        ))
        .limit(1);

      if (todayLeaves[0]) {
        await tx
          .update(absenceRequests)
          .set({
            type: leaveType,
            reason: leaveReason,
            status: 'approved',
            version: todayLeaves[0].version + 1,
            updatedAt: sql`CURRENT_TIMESTAMP(6)`,
          })
          .where(eq(absenceRequests.id, todayLeaves[0].id));
      } else {
        const [insertedLeave] = await tx
          .insert(absenceRequests)
          .values({
            requestedBy: staffIdNum,
            participantUserId: participantIdNum,
            startDate: targetDate,
            endDate: targetDate,
            type: leaveType,
            reason: leaveReason,
            status: 'approved',
          })
          .returning({ id: absenceRequests.id, version: absenceRequests.version });

        if (insertedLeave) {
          await tx.insert(absenceDecisions).values({
            absenseRequestId: insertedLeave.id,
            decidedBy: staffIdNum,
            requestVersion: insertedLeave.version,
            decision: 'approved',
            reason: leaveReason,
          });
        }
      }
    } else {
      await tx.delete(attendance).where(eq(attendance.attendanceRecordId, recordId));

      await tx
        .update(workSessions)
        .set({ status: 'cancelled', updatedAt: sql`CURRENT_TIMESTAMP(6)` })
        .where(eq(workSessions.id, sessionId));

      await tx
        .update(attendanceRecords)
        .set({
          status: 'absent',
          effectiveCheckInAt: null,
          effectiveCheckOutAt: null,
          isLate: false,
          lateMinutes: 0,
          lateSeconds: 0,
          lateReason: null,
          checkoutOutsideRadius: false,
          version: sql`${attendanceRecords.version} + 1`,
          updatedAt: sql`CURRENT_TIMESTAMP(6)`,
        })
        .where(eq(attendanceRecords.id, recordId));

      const singleDayLeaves = await tx
        .select({ id: absenceRequests.id, version: absenceRequests.version })
        .from(absenceRequests)
        .where(and(
          eq(absenceRequests.participantUserId, participantIdNum),
          eq(absenceRequests.startDate, targetDate),
          eq(absenceRequests.endDate, targetDate),
          inArray(absenceRequests.status, ['approved', 'pending']),
        ));

      for (const leave of singleDayLeaves) {
        await tx
          .update(absenceRequests)
          .set({ status: 'cancelled', version: leave.version + 1, updatedAt: sql`CURRENT_TIMESTAMP(6)` })
          .where(eq(absenceRequests.id, leave.id));
      }
    }

    pendingAudit = {
      actorUserId: Number.isFinite(staffIdNum) ? staffIdNum : null,
      authorityScope: 'staff_presensi',
      action: 'staff_today_attendance_updated',
      entityType: 'attendance_record',
      entityId: String(recordId),
      safeChanges: {
        participantUserId: participantIdNum,
        workDate: targetDate,
        attendanceMode: mode,
        previousStatus,
        nextStatus: mode === 'check_out' ? 'completed' : input.status,
        lateMinutes: mode === 'check_in' && input.status === 'hadir_telat' ? input.lateMinutes : 0,
        reason: trimmedReason || null,
        checkoutLocation: mode === 'check_out' ? input.checkoutLocation ?? null : null,
      },
    };

    return {
      participant_user_id: String(participantIdNum),
      work_date: targetDate,
      attendance_mode: mode,
      status: mode === 'check_out' ? 'completed' : input.status!,
      checkout_location: mode === 'check_out' ? input.checkoutLocation ?? null : null,
    };
  });

  if (pendingAudit) {
    logActivity(pendingAudit);
  }

  return updatedResult;
}
