import { and, asc, eq, gte, isNull, lte, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import {
  absenseRequestInSigmaPresensi as absenceRequests,
  attendanceInSigmaPresensi as attendance,
  attendancePhotosInSigmaPresensi as attendancePhotos,
  attendanceRecordsInSigmaPresensi as attendanceRecords,
  auditEventsInSigmaPresensi as auditEvents,
  pesertaInSigmaPresensi as peserta,
  placementsInSigmaPresensi as placements,
  usersInSigmaPresensi as users,
  workSessionsInSigmaPresensi as workSessions,
} from '../db/schema/schema.js';

import { evaluateLateCheckoutEligibility } from '../services/AttendancePolicy.service.js';
import { isShiftOperatingOnDate, StaffScheduleModel } from './StaffScheduleModel.js';

export type CalendarDayStatus =
  | 'Hadir'
  | 'Izin'
  | 'Tidak Hadir'
  | 'Belum Presensi'
  | 'Belum Presensi Pulang'
  | 'Non Aktif'
  | 'Libur'
  | 'Tidak Ada Jadwal';

export type ParticipantAccountStatus = 'Aktif' | 'Non Aktif';

export type InactiveInterval = {
  from: string;
  until: string | null;
  reason: string;
  kind: 'account' | 'period';
};

export type ParticipantStatusAuditEvent = {
  action: string;
  safeChanges: unknown;
  occurredAt: string;
};

export type CalendarParticipantOption = {
  participant_user_id: string;
  name: string;
  user_name: string;
  institution_type: string;
  institution_name: string;
  program_type: string;
  start_date: string;
  end_date: string;
  account_status: ParticipantAccountStatus;
  inactive_reason: string | null;
  inactive_since: string | null;
};

export type CalendarDayRecord = {
  date: string;
  day: number;
  status: CalendarDayStatus;
  check_in_at: string | null;
  check_out_at: string | null;
  check_in_photo_id?: string | null;
  check_out_photo_id?: string | null;
  check_in_by_staff?: boolean;
  check_out_by_staff?: boolean;
  is_late: boolean;
  late_minutes: number;
  late_seconds: number;
  late_reason: string | null;
  checkout_outside_radius: boolean;
  leave_type: string | null;
  leave_reason: string | null;
  attendance_note: string | null;
  can_late_checkout: boolean;
};

export type StaffAttendanceCalendarData = {
  month: string;
  today: string;
  participants: CalendarParticipantOption[];
  selectedParticipant: CalendarParticipantOption | null;
  summary: {
    hadir: number;
    izin: number;
    tidakHadir: number;
    belumPresensi: number;
    totalTerjadwal: number;
  };
  days: CalendarDayRecord[];
};

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function jakartaTodayDate(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
}

export function toJakartaDateString(timestamp: string | null | undefined, fallback: string): string {
  if (!timestamp) return fallback;
  const parsed = new Date(timestamp);
  if (Number.isNaN(parsed.getTime())) return fallback;
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(parsed);
}

export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [yearStr, monthStr, dayStr] = isoDate.split('-');
  const date = new Date(Date.UTC(Number(yearStr), Number(monthStr) - 1, Number(dayStr) + deltaDays));
  return date.toISOString().slice(0, 10);
}

export function getMonthDateRange(month: string): { startDate: string; endDate: string; daysInMonth: number } {
  const [yearStr, monthStr] = month.split('-');
  const year = Number(yearStr);
  const monthIndex = Number(monthStr);
  const daysInMonth = new Date(Date.UTC(year, monthIndex, 0)).getUTCDate();
  const startDate = `${month}-01`;
  const endDate = `${month}-${String(daysInMonth).padStart(2, '0')}`;
  return { startDate, endDate, daysInMonth };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function readIsoDate(value: unknown): string | null {
  return typeof value === 'string' && ISO_DATE_PATTERN.test(value) ? value : null;
}

export function buildParticipantActivityProfile(input: {
  startDate: string;
  endDate: string;
  today: string;
  userStatus: string;
  placementStatus: string;
  userUpdatedAt: string;
  statusEvents: ParticipantStatusAuditEvent[];
}): {
  accountStatus: ParticipantAccountStatus;
  inactiveReason: string | null;
  inactiveSince: string | null;
  intervals: InactiveInterval[];
} {
  const userUpdatedDate = toJakartaDateString(input.userUpdatedAt, input.today);
  const intervals: InactiveInterval[] = [];
  let pendingAccountInactiveFrom: string | null = null;

  for (const event of input.statusEvents) {
    const changes = asRecord(event.safeChanges);
    if (event.action === 'participant_account_status_changed') {
      const nextStatus = changes?.nextStatus;
      const effectiveDate = readIsoDate(changes?.effectiveDate) ?? toJakartaDateString(event.occurredAt, input.today);
      if (nextStatus === 'inactive' && pendingAccountInactiveFrom === null) {
        pendingAccountInactiveFrom = effectiveDate;
      } else if (nextStatus === 'active' && pendingAccountInactiveFrom !== null) {
        if (effectiveDate > pendingAccountInactiveFrom) {
          intervals.push({
            from: pendingAccountInactiveFrom,
            until: effectiveDate,
            reason: 'Akun dinonaktifkan oleh staff',
            kind: 'account',
          });
        }
        pendingAccountInactiveFrom = null;
      }
      continue;
    }

    if (event.action === 'participant_period_reactivated') {
      const inactiveFrom = readIsoDate(changes?.inactiveFrom);
      const reactivatedAt = readIsoDate(changes?.reactivatedAt);
      if (inactiveFrom && reactivatedAt && reactivatedAt > inactiveFrom) {
        intervals.push({
          from: inactiveFrom,
          until: reactivatedAt,
          reason: 'Selesai prakerin',
          kind: 'period',
        });
      }
    }
  }

  if (input.userStatus !== 'active') {
    const openFrom = pendingAccountInactiveFrom ?? userUpdatedDate;
    pendingAccountInactiveFrom = openFrom;
    intervals.push({
      from: openFrom,
      until: null,
      reason: 'Akun dinonaktifkan oleh staff',
      kind: 'account',
    });
  } else if (pendingAccountInactiveFrom !== null && userUpdatedDate > pendingAccountInactiveFrom) {
    intervals.push({
      from: pendingAccountInactiveFrom,
      until: userUpdatedDate,
      reason: 'Akun dinonaktifkan oleh staff',
      kind: 'account',
    });
    pendingAccountInactiveFrom = null;
  }

  const periodEnded = input.endDate < input.today || input.placementStatus === 'Selesai';
  const periodStopDate = shiftIsoDate(input.endDate, 1);
  if (periodEnded) {
    intervals.push({
      from: periodStopDate,
      until: null,
      reason: 'Selesai prakerin',
      kind: 'period',
    });
  }

  if (input.userStatus !== 'active') {
    return {
      accountStatus: 'Non Aktif',
      inactiveReason: 'Akun dinonaktifkan oleh staff',
      inactiveSince: pendingAccountInactiveFrom,
      intervals,
    };
  }

  if (periodEnded) {
    return {
      accountStatus: 'Non Aktif',
      inactiveReason: 'Selesai prakerin',
      inactiveSince: periodStopDate,
      intervals,
    };
  }

  if (input.startDate > input.today) {
    return {
      accountStatus: 'Non Aktif',
      inactiveReason: 'Belum mulai prakerin',
      inactiveSince: null,
      intervals,
    };
  }

  return {
    accountStatus: 'Aktif',
    inactiveReason: null,
    inactiveSince: null,
    intervals,
  };
}

export function findMatchingInactiveInterval(
  date: string,
  intervals: readonly InactiveInterval[],
): InactiveInterval | null {
  return intervals.find((interval) => date >= interval.from && (interval.until === null || date < interval.until)) ?? null;
}

export function resolveCalendarDayStatus(input: {
  hasCheckIn: boolean;
  hasCheckOut?: boolean;
  hasApprovedLeave: boolean;
  hasSession: boolean;
  recordStatus: string | null;
  isAccountInactive?: boolean;
  isDeactivationBoundaryDay?: boolean;
  isBeforeStartDate?: boolean;
  isHoliday?: boolean;
  isToday?: boolean;
}): CalendarDayStatus {
  const hasCompleteAttendance =
    input.recordStatus === 'completed' || (input.hasCheckIn && Boolean(input.hasCheckOut));
  const hasPartialCheckIn =
    !hasCompleteAttendance && (input.hasCheckIn || input.recordStatus === 'in_progress');
  const allowRecordedOutcome = !input.isAccountInactive || Boolean(input.isDeactivationBoundaryDay);

  if (allowRecordedOutcome && hasCompleteAttendance) return 'Hadir';
  if (allowRecordedOutcome && input.hasApprovedLeave) return 'Izin';
  if (input.isAccountInactive) {
    if (input.isDeactivationBoundaryDay && hasPartialCheckIn && input.recordStatus !== 'absent') {
      return 'Belum Presensi Pulang';
    }
    return 'Non Aktif';
  }
  if (input.isBeforeStartDate) {
    return input.isHoliday ? 'Libur' : 'Tidak Ada Jadwal';
  }
  if (input.recordStatus === 'absent') return 'Tidak Hadir';
  if (hasPartialCheckIn) {
    return 'Belum Presensi Pulang';
  }
  if (input.hasSession) return 'Belum Presensi';
  if (input.isHoliday) return 'Libur';
  return 'Tidak Ada Jadwal';
}

function managedParticipantFilter() {
  return and(
    isNull(placements.deletedAt),
    isNull(peserta.deletedAt),
    eq(users.role, 'peserta'),
    isNull(users.deletedAt),
  );
}

function summarizeAccountForList(input: {
  startDate: string;
  endDate: string;
  today: string;
  userStatus: string;
  placementStatus: string;
  userUpdatedAt: string;
}): {
  account_status: ParticipantAccountStatus;
  inactive_reason: string | null;
  inactive_since: string | null;
} {
  const profile = buildParticipantActivityProfile({
    ...input,
    statusEvents: [],
  });
  return {
    account_status: profile.accountStatus,
    inactive_reason: profile.inactiveReason,
    inactive_since: profile.inactiveSince,
  };
}

export const StaffAttendanceCalendarModel = {
  async listManagedParticipants(): Promise<CalendarParticipantOption[]> {
    const today = jakartaTodayDate();
    const rows = await db
      .select({
        userId: peserta.userId,
        name: peserta.namaLengkap,
        userName: users.userName,
        institutionType: peserta.jenisInstitutPendidikan,
        institutionName: peserta.namaInstitutPendidikan,
        programType: peserta.jenisPrakerin,
        startDate: peserta.mulaiPrakerin,
        endDate: peserta.selesaiPrakerin,
        userStatus: users.status,
        placementStatus: placements.status,
        userUpdatedAt: users.updatedAt,
      })
      .from(peserta)
      .innerJoin(placements, eq(placements.participantUserId, peserta.userId))
      .innerJoin(users, eq(users.id, peserta.userId))
      .where(managedParticipantFilter())
      .orderBy(asc(peserta.namaLengkap));

    const deduped = new Map<string, CalendarParticipantOption>();
    for (const row of rows) {
      const id = String(row.userId);
      const summary = summarizeAccountForList({
        startDate: row.startDate,
        endDate: row.endDate,
        today,
        userStatus: row.userStatus,
        placementStatus: row.placementStatus,
        userUpdatedAt: row.userUpdatedAt,
      });
      const existing = deduped.get(id);
      if (existing && existing.account_status === 'Aktif' && summary.account_status !== 'Aktif') {
        continue;
      }
      deduped.set(id, {
        participant_user_id: id,
        name: row.name,
        user_name: row.userName,
        institution_type: row.institutionType,
        institution_name: row.institutionName,
        program_type: row.programType,
        start_date: row.startDate,
        end_date: row.endDate,
        ...summary,
      });
    }

    return Array.from(deduped.values()).sort((a, b) => {
      if (a.account_status !== b.account_status) {
        return a.account_status === 'Aktif' ? -1 : 1;
      }
      return a.name.localeCompare(b.name, 'id', { sensitivity: 'base' });
    });
  },

  async getParticipantMonthRecap(participantUserId: number | null, month: string): Promise<StaffAttendanceCalendarData | null> {
    const today = jakartaTodayDate();
    const participants = await this.listManagedParticipants();
    const { startDate, endDate, daysInMonth } = getMonthDateRange(month);

    if (!participants.length) {
      return {
        month,
        today,
        participants: [],
        selectedParticipant: null,
        summary: { hadir: 0, izin: 0, tidakHadir: 0, belumPresensi: 0, totalTerjadwal: 0 },
        days: [],
      };
    }

    const baseParticipant = participantUserId !== null
      ? participants.find((item) => item.participant_user_id === String(participantUserId)) ?? null
      : participants[0] ?? null;

    if (!baseParticipant) return null;

    const targetUserId = Number(baseParticipant.participant_user_id);

    const [sessionRows, leaveRows, statusMetaRows, auditRows, activeShift] = await Promise.all([
      db
        .select({
          workDate: workSessions.workDate,
          recordStatus: attendanceRecords.status,
          isLate: attendanceRecords.isLate,
          lateMinutes: attendanceRecords.lateMinutes,
          lateSeconds: attendanceRecords.lateSeconds,
          lateReason: attendanceRecords.lateReason,
          checkoutOutsideRadius: attendanceRecords.checkoutOutsideRadius,
          checkInAt: sql<string | null>`COALESCE(max(${attendance.occurredAtServer}) filter (where ${attendance.type} = 'check_in'), ${attendanceRecords.effectiveCheckInAt})`,
          checkOutAt: sql<string | null>`COALESCE(max(${attendance.occurredAtServer}) filter (where ${attendance.type} = 'check_out'), ${attendanceRecords.effectiveCheckOutAt})`,
          checkInPhotoId: sql<string | null>`max(${attendancePhotos.id}) filter (where ${attendance.type} = 'check_in')::text`,
          checkOutPhotoId: sql<string | null>`max(${attendancePhotos.id}) filter (where ${attendance.type} = 'check_out')::text`,
          hasCheckInEvent: sql<boolean>`count(${attendance.id}) filter (where ${attendance.type} = 'check_in') > 0`,
          hasCheckOutEvent: sql<boolean>`count(${attendance.id}) filter (where ${attendance.type} = 'check_out') > 0`,
        })
        .from(workSessions)
        .leftJoin(attendanceRecords, eq(attendanceRecords.workSessionId, workSessions.id))
        .leftJoin(attendance, eq(attendance.attendanceRecordId, attendanceRecords.id))
        .leftJoin(attendancePhotos, and(
          eq(attendancePhotos.verificationId, attendance.verificationId),
          eq(attendancePhotos.status, 'available'),
          isNull(attendancePhotos.deletedAt),
        ))
        .where(and(
          eq(workSessions.participantUserId, targetUserId),
          gte(workSessions.workDate, startDate),
          lte(workSessions.workDate, endDate),
        ))
        .groupBy(
          workSessions.workDate,
          attendanceRecords.status,
          attendanceRecords.isLate,
          attendanceRecords.lateMinutes,
          attendanceRecords.lateSeconds,
          attendanceRecords.lateReason,
          attendanceRecords.checkoutOutsideRadius,
          attendanceRecords.effectiveCheckInAt,
          attendanceRecords.effectiveCheckOutAt,
        ),
      db
        .select({
          startDate: absenceRequests.startDate,
          endDate: absenceRequests.endDate,
          type: absenceRequests.type,
          reason: absenceRequests.reason,
        })
        .from(absenceRequests)
        .where(and(
          eq(absenceRequests.participantUserId, targetUserId),
          eq(absenceRequests.status, 'approved'),
          lte(absenceRequests.startDate, endDate),
          gte(absenceRequests.endDate, startDate),
        )),
      db
        .select({
          userStatus: users.status,
          userUpdatedAt: users.updatedAt,
          placementStatus: placements.status,
        })
        .from(peserta)
        .innerJoin(placements, eq(placements.participantUserId, peserta.userId))
        .innerJoin(users, eq(users.id, peserta.userId))
        .where(and(managedParticipantFilter(), eq(peserta.userId, targetUserId)))
        .limit(1),
      db
        .select({
          action: auditEvents.action,
          safeChanges: auditEvents.safeChanges,
          occurredAt: auditEvents.occurredAt,
        })
        .from(auditEvents)
        .where(and(
          eq(auditEvents.entityType, 'participant_account'),
          eq(auditEvents.entityId, String(targetUserId)),
        ))
        .orderBy(asc(auditEvents.occurredAt), asc(auditEvents.id)),
      StaffScheduleModel.findActiveShift(),
    ]);

    const statusMeta = statusMetaRows[0];
    const activityProfile = buildParticipantActivityProfile({
      startDate: baseParticipant.start_date,
      endDate: baseParticipant.end_date,
      today,
      userStatus: statusMeta?.userStatus ?? (baseParticipant.account_status === 'Aktif' ? 'active' : 'inactive'),
      placementStatus: statusMeta?.placementStatus ?? 'Aktif',
      userUpdatedAt: statusMeta?.userUpdatedAt ?? today,
      statusEvents: auditRows,
    });

    const selectedParticipant: CalendarParticipantOption = {
      ...baseParticipant,
      account_status: activityProfile.accountStatus,
      inactive_reason: activityProfile.inactiveReason,
      inactive_since: activityProfile.inactiveSince,
    };

    const sessionByDate = new Map<string, {
      recordStatus: string | null;
      isLate: boolean;
      lateMinutes: number;
      lateSeconds: number;
      lateReason: string | null;
      checkoutOutsideRadius: boolean;
      checkInAt: string | null;
      checkOutAt: string | null;
      checkInPhotoId: string | null;
      checkOutPhotoId: string | null;
      hasCheckInEvent: boolean;
      hasCheckOutEvent: boolean;
    }>();

    for (const row of sessionRows) {
      const existing = sessionByDate.get(row.workDate);
      if (!existing || (!existing.checkInAt && row.checkInAt)) {
        sessionByDate.set(row.workDate, {
          recordStatus: row.recordStatus,
          isLate: Boolean(row.isLate),
          lateMinutes: Number(row.lateMinutes ?? 0),
          lateSeconds: Number(row.lateSeconds ?? 0),
          lateReason: row.lateReason ?? null,
          checkoutOutsideRadius: Boolean(row.checkoutOutsideRadius),
          checkInAt: row.checkInAt,
          checkOutAt: row.checkOutAt,
          checkInPhotoId: row.checkInPhotoId ?? null,
          checkOutPhotoId: row.checkOutPhotoId ?? null,
          hasCheckInEvent: Boolean(row.hasCheckInEvent),
          hasCheckOutEvent: Boolean(row.hasCheckOutEvent),
        });
      }
    }

    const days: CalendarDayRecord[] = [];
    const summary = { hadir: 0, izin: 0, tidakHadir: 0, belumPresensi: 0, totalTerjadwal: 0 };

    for (let day = 1; day <= daysInMonth; day += 1) {
      const date = `${month}-${String(day).padStart(2, '0')}`;
      const session = sessionByDate.get(date);
      const leave = leaveRows.find((item) => item.startDate <= date && item.endDate >= date);
      const inactiveMatch = findMatchingInactiveInterval(date, activityProfile.intervals);
      const isAccountInactive = Boolean(inactiveMatch);
      const isDeactivationBoundaryDay = Boolean(
        inactiveMatch
        && inactiveMatch.kind === 'account'
        && date === inactiveMatch.from
        && date <= selectedParticipant.end_date,
      );

      const isHoliday = Boolean(activeShift && !isShiftOperatingOnDate(activeShift.hari, date));

      const status = resolveCalendarDayStatus({
        hasCheckIn: Boolean(session?.checkInAt),
        hasCheckOut: Boolean(session?.checkOutAt),
        hasApprovedLeave: Boolean(leave),
        hasSession: Boolean(session),
        recordStatus: session?.recordStatus ?? null,
        isAccountInactive,
        isDeactivationBoundaryDay,
        isBeforeStartDate: date < selectedParticipant.start_date,
        isHoliday,
        isToday: date >= today,
      });

      if (status === 'Hadir') {
        summary.hadir += 1;
        summary.totalTerjadwal += 1;
      } else if (status === 'Izin') {
        summary.izin += 1;
        summary.totalTerjadwal += 1;
      } else if (status === 'Tidak Hadir') {
        summary.tidakHadir += 1;
        summary.totalTerjadwal += 1;
      } else if (status === 'Belum Presensi' || status === 'Belum Presensi Pulang') {
        summary.belumPresensi += 1;
        summary.totalTerjadwal += 1;
      }

      const preserveAttendanceTrail =
        status === 'Hadir'
        || status === 'Belum Presensi Pulang'
        || (status === 'Tidak Hadir' && Boolean(session));

      const canLateCheckout = Boolean(
        !isAccountInactive
        && !leave
        && date >= selectedParticipant.start_date
        && evaluateLateCheckoutEligibility({
          workDate: date,
          today,
          hasCheckIn: Boolean(session?.checkInAt),
          hasCheckOut: Boolean(session?.checkOutAt),
          recordStatus: session?.recordStatus ?? null,
        }).eligible,
      );

      let attendanceNote: string | null = null;
      if (status === 'Belum Presensi Pulang') {
        attendanceNote = 'Sudah presensi masuk, belum melakukan presensi pulang';
      } else if (status === 'Tidak Hadir' && (session?.checkInAt || session?.recordStatus === 'in_progress')) {
        attendanceNote = canLateCheckout
          ? 'Presensi masuk tercatat, belum presensi pulang (masih dalam batas H+1)'
          : 'Presensi masuk tercatat, tidak melakukan presensi pulang';
      }

      days.push({
        date,
        day,
        status,
        check_in_at: preserveAttendanceTrail ? session?.checkInAt ?? null : null,
        check_out_at: preserveAttendanceTrail ? session?.checkOutAt ?? null : null,
        check_in_photo_id: preserveAttendanceTrail ? session?.checkInPhotoId ?? null : null,
        check_out_photo_id: preserveAttendanceTrail ? session?.checkOutPhotoId ?? null : null,
        check_in_by_staff: preserveAttendanceTrail ? Boolean(session?.checkInAt) && !Boolean(session?.hasCheckInEvent) : false,
        check_out_by_staff: preserveAttendanceTrail ? Boolean(session?.checkOutAt) && !Boolean(session?.hasCheckOutEvent) : false,
        is_late: preserveAttendanceTrail ? Boolean(session?.isLate) : false,
        late_minutes: preserveAttendanceTrail ? Number(session?.lateMinutes ?? 0) : 0,
        late_seconds: preserveAttendanceTrail ? Number(session?.lateSeconds ?? 0) : 0,
        late_reason: preserveAttendanceTrail ? session?.lateReason ?? null : null,
        checkout_outside_radius: status === 'Hadir' ? Boolean(session?.checkoutOutsideRadius) : false,
        leave_type: status === 'Izin' ? leave?.type ?? null : null,
        leave_reason: status === 'Izin' ? leave?.reason ?? null : null,
        attendance_note: attendanceNote,
        can_late_checkout: canLateCheckout,
      });
    }

    return {
      month,
      today,
      participants,
      selectedParticipant,
      summary,
      days,
    };
  },
};
