import { and, desc, eq, gte, inArray, isNull, lte, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import {
  absenseDecisionsInSigmaPresensi as absenceDecisions,
  absenseRequestInSigmaPresensi as absenceRequests,
  attendanceDocumentInSigmaPresensi as attendanceDocuments,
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
import { DEFAULT_ACCOUNT_PASSWORD, jakartaToday } from '../services/accountCredentials.js';
import { verifyPassword } from '../services/password.js';
import { buildShiftPolicySnapshot, evaluateCheckInWindow, evaluateLateCheckoutEligibility } from '../services/AttendancePolicy.service.js';
import { buildJakartaUtcTimestamp, ensureTodayWorkSessions } from '../services/DailyWorkSession.service.js';
import { getParticipantEligibleMissedCheckout, type MissedCheckoutCandidate } from '../services/MissedCheckout.service.js';
import { isShiftOperatingOnDate, StaffScheduleModel, type ActiveShiftInfo, type StaffScheduleRow } from './StaffScheduleModel.js';
import {
  buildParticipantActivityProfile,
  findMatchingInactiveInterval,
  getMonthDateRange,
  resolveCalendarDayStatus,
  type CalendarDayRecord,
} from './StaffAttendanceCalendarModel.js';

export type ParticipantProfileInfo = {
  user_id: string;
  user_name: string;
  email: string;
  role: string;
  account_status: string;
  nama_lengkap: string;
  no_telp: string;
  jenis_institut_pendidikan: string;
  nama_institut_pendidikan: string;
  jenis_prakerin: string;
  mulai_prakerin: string;
  selesai_prakerin: string;
  placement_id: string;
  placement_status: 'Aktif' | 'Selesai';
  staff_name: string | null;
  password_changed: boolean;
};

export type ParticipantTodayStatus =
  | 'Hadir'
  | 'Hadir (Telat)'
  | 'Belum Presensi Pulang'
  | 'Izin'
  | 'Tidak Hadir'
  | 'Belum Presensi'
  | 'Libur / Non Operasional';

export type ParticipantTodayState = {
  work_date: string;
  status: ParticipantTodayStatus;
  is_open_today: boolean;
  check_in_window_open: boolean;
  check_in_window_status: 'open' | 'not_open' | 'closed';
  active_shift: (ActiveShiftInfo & {
    location_latitude: string;
    location_longitude: string;
  }) | null;
  check_in_at: string | null;
  check_out_at: string | null;
  is_late: boolean;
  late_minutes: number;
  late_seconds: number;
  late_reason: string | null;
  checkout_outside_radius: boolean;
  leave_type: string | null;
  leave_reason: string | null;
  check_in_photo_id: string | null;
  check_out_photo_id: string | null;
};

export type ParticipantLeaveItem = {
  id: string;
  type: 'Izin' | 'Sakit' | 'Cuti';
  start_date: string;
  end_date: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  version: number;
  decision_reason: string | null;
  decided_at: string | null;
  decided_by_name: string | null;
  document_id: string | null;
  document_mime_type: string | null;
  created_at: string;
};

export type ParticipantHistoryItem = {
  work_date: string;
  shift_name: string;
  location_name: string;
  status: CalendarDayRecord['status'];
  check_in_at: string | null;
  check_out_at: string | null;
  is_late: boolean;
  late_minutes: number;
  late_seconds: number;
  late_reason: string | null;
  checkout_outside_radius: boolean;
  leave_type: string | null;
  leave_reason: string | null;
  check_in_photo_id: string | null;
  check_out_photo_id: string | null;
  attendance_note: string | null;
};

export type ParticipantDashboardPayload = {
  month: string;
  today_date: string;
  participant: ParticipantProfileInfo;
  today: ParticipantTodayState;
  missedCheckout: MissedCheckoutCandidate | null;
  summary: {
    hadir: number;
    izin: number;
    tidakHadir: number;
    belumPresensi: number;
    totalTerjadwal: number;
  };
  days: CalendarDayRecord[];
  recentLeaves: ParticipantLeaveItem[];
};

const VALID_MONTH_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

export function resolveValidMonth(monthParam?: string): string {
  if (monthParam && VALID_MONTH_REGEX.test(monthParam)) return monthParam;
  return jakartaToday().slice(0, 7);
}

export async function findActiveShiftWithCoords(): Promise<(ActiveShiftInfo & {
  location_latitude: string;
  location_longitude: string;
}) | null> {
  const activeShift = await StaffScheduleModel.findActiveShift();
  if (!activeShift) return null;

  const locationRows = await db
    .select({
      latitude: locations.latitude,
      longitude: locations.longitude,
    })
    .from(locations)
    .where(and(eq(locations.id, Number(activeShift.location_id)), isNull(locations.deletedAt)))
    .limit(1);

  if (!locationRows[0]) return null;

  return {
    ...activeShift,
    location_latitude: locationRows[0].latitude,
    location_longitude: locationRows[0].longitude,
  };
}

export const PesertaPortalModel = {
  async getParticipantProfile(userId: number): Promise<ParticipantProfileInfo | null> {
    const rows = await db
      .select({
        userId: users.id,
        userName: users.userName,
        email: users.email,
        passwordHash: users.passwordHash,
        role: users.role,
        accountStatus: users.status,
        namaLengkap: peserta.namaLengkap,
        noTelp: peserta.noTelp,
        jenisInstitut: peserta.jenisInstitutPendidikan,
        namaInstitut: peserta.namaInstitutPendidikan,
        jenisPrakerin: peserta.jenisPrakerin,
        mulaiPrakerin: peserta.mulaiPrakerin,
        selesaiPrakerin: peserta.selesaiPrakerin,
        placementId: placements.id,
        placementStatus: placements.status,
        staffUserId: placements.staffUserId,
      })
      .from(peserta)
      .innerJoin(users, eq(users.id, peserta.userId))
      .innerJoin(placements, eq(placements.participantUserId, peserta.userId))
      .where(and(
        eq(peserta.userId, userId),
        eq(users.role, 'peserta'),
        isNull(users.deletedAt),
        isNull(peserta.deletedAt),
        isNull(placements.deletedAt),
      ))
      .orderBy(desc(placements.status), desc(placements.createdAt))
      .limit(1);

    const row = rows[0];
    if (!row) return null;

    const staffRows = await db
      .select({ namaAkun: users.namaAkun, userName: users.userName })
      .from(users)
      .where(eq(users.id, row.staffUserId))
      .limit(1);

    const today = jakartaToday();
    const isWithinPeriod = row.mulaiPrakerin <= today && row.selesaiPrakerin >= today;
    const computedPlacementStatus: 'Aktif' | 'Selesai' =
      row.placementStatus === 'Aktif' && isWithinPeriod ? 'Aktif' : 'Selesai';
    const passwordChanged = row.passwordHash
      ? !(await verifyPassword(row.passwordHash, DEFAULT_ACCOUNT_PASSWORD))
      : false;

    return {
      user_id: String(row.userId),
      user_name: row.userName,
      email: row.email,
      role: row.role,
      account_status: row.accountStatus,
      nama_lengkap: row.namaLengkap,
      no_telp: row.noTelp,
      jenis_institut_pendidikan: row.jenisInstitut,
      nama_institut_pendidikan: row.namaInstitut,
      jenis_prakerin: row.jenisPrakerin,
      mulai_prakerin: row.mulaiPrakerin,
      selesai_prakerin: row.selesaiPrakerin,
      placement_id: String(row.placementId),
      placement_status: computedPlacementStatus,
      staff_name: staffRows[0]?.namaAkun || staffRows[0]?.userName || null,
      password_changed: passwordChanged,
    };
  },

  async listLeaveRequests(participantUserId: number): Promise<ParticipantLeaveItem[]> {
    const requestRows = await db
      .select({
        id: absenceRequests.id,
        type: absenceRequests.type,
        startDate: absenceRequests.startDate,
        endDate: absenceRequests.endDate,
        reason: absenceRequests.reason,
        status: absenceRequests.status,
        version: absenceRequests.version,
        createdAt: absenceRequests.createdAt,
      })
      .from(absenceRequests)
      .where(eq(absenceRequests.participantUserId, participantUserId))
      .orderBy(desc(absenceRequests.createdAt), desc(absenceRequests.id));

    if (requestRows.length === 0) return [];

    const [decisionRows, documentRows] = await Promise.all([
      db
        .select({
          absenseRequestId: absenceDecisions.absenseRequestId,
          requestVersion: absenceDecisions.requestVersion,
          reason: absenceDecisions.reason,
          decidedAt: absenceDecisions.decidedAt,
          deciderName: users.namaAkun,
          deciderUserName: users.userName,
        })
        .from(absenceDecisions)
        .innerJoin(users, eq(users.id, absenceDecisions.decidedBy))
        .innerJoin(absenceRequests, eq(absenceRequests.id, absenceDecisions.absenseRequestId))
        .where(eq(absenceRequests.participantUserId, participantUserId))
        .orderBy(desc(absenceDecisions.decidedAt)),
      db
        .select({
          id: attendanceDocuments.id,
          absenseRequestId: attendanceDocuments.absenseRequestId,
          mimeType: attendanceDocuments.mimeType,
        })
        .from(attendanceDocuments)
        .where(eq(attendanceDocuments.ownerUserId, participantUserId))
        .orderBy(desc(attendanceDocuments.createdAt)),
    ]);

    const decisionByRequest = new Map<number, (typeof decisionRows)[number]>();
    for (const row of decisionRows) {
      if (!decisionByRequest.has(row.absenseRequestId)) {
        decisionByRequest.set(row.absenseRequestId, row);
      }
    }

    const docByRequest = new Map<number, (typeof documentRows)[number]>();
    for (const doc of documentRows) {
      if (doc.absenseRequestId !== null && !docByRequest.has(doc.absenseRequestId)) {
        docByRequest.set(doc.absenseRequestId, doc);
      }
    }

    return requestRows.map((row) => {
      const decision = decisionByRequest.get(row.id);
      const doc = docByRequest.get(row.id);
      return {
        id: String(row.id),
        type: row.type as ParticipantLeaveItem['type'],
        start_date: row.startDate,
        end_date: row.endDate,
        reason: row.reason,
        status: row.status as ParticipantLeaveItem['status'],
        version: row.version,
        decision_reason: decision?.reason ?? null,
        decided_at: decision?.decidedAt ?? null,
        decided_by_name: decision ? (decision.deciderName || decision.deciderUserName) : null,
        document_id: doc ? String(doc.id) : null,
        document_mime_type: doc?.mimeType ?? null,
        created_at: row.createdAt,
      };
    });
  },

  async getTodayState(participantUserId: number): Promise<ParticipantTodayState> {
    const now = new Date();
    const today = jakartaToday(now);

    const loadTodaySnapshot = async () => Promise.all([
      findActiveShiftWithCoords(),
      db
        .select({
          wsStatus: workSessions.status,
          shiftId: workSessions.shiftId,
          locationId: workSessions.locationId,
          policySnapshot: workSessions.policySnapshot,
          startAtUtc: workSessions.startAtUtc,
          endAtUtc: workSessions.endAtUtc,
          recordId: attendanceRecords.id,
          recordStatus: attendanceRecords.status,
          isLate: attendanceRecords.isLate,
          lateMinutes: attendanceRecords.lateMinutes,
          lateSeconds: attendanceRecords.lateSeconds,
          lateReason: attendanceRecords.lateReason,
          checkoutOutsideRadius: attendanceRecords.checkoutOutsideRadius,
          checkInAt: sql<string | null>`COALESCE(max(${attendance.occurredAtServer}) filter (where ${attendance.type} = 'check_in'), ${attendanceRecords.effectiveCheckInAt})`,
          checkOutAt: sql<string | null>`COALESCE(max(${attendance.occurredAtServer}) filter (where ${attendance.type} = 'check_out'), ${attendanceRecords.effectiveCheckOutAt})`,
          checkInPhotoId: sql<string | null>`(max(${attendancePhotos.id}) filter (where ${attendance.type} = 'check_in' and ${attendancePhotos.status} = 'available' and ${attendancePhotos.deletedAt} is null))::text`,
          checkOutPhotoId: sql<string | null>`(max(${attendancePhotos.id}) filter (where ${attendance.type} = 'check_out' and ${attendancePhotos.status} = 'available' and ${attendancePhotos.deletedAt} is null))::text`,
        })
        .from(workSessions)
        .leftJoin(attendanceRecords, eq(attendanceRecords.workSessionId, workSessions.id))
        .leftJoin(attendance, eq(attendance.attendanceRecordId, attendanceRecords.id))
        .leftJoin(attendancePhotos, eq(attendancePhotos.verificationId, attendance.verificationId))
        .where(and(eq(workSessions.participantUserId, participantUserId), eq(workSessions.workDate, today)))
        .groupBy(
          workSessions.id,
          attendanceRecords.id,
          attendanceRecords.status,
          attendanceRecords.isLate,
          attendanceRecords.lateMinutes,
          attendanceRecords.lateSeconds,
          attendanceRecords.lateReason,
          attendanceRecords.checkoutOutsideRadius,
          attendanceRecords.effectiveCheckInAt,
          attendanceRecords.effectiveCheckOutAt,
        )
        .limit(1),
      db
        .select({
          type: absenceRequests.type,
          reason: absenceRequests.reason,
        })
        .from(absenceRequests)
        .where(and(
          eq(absenceRequests.participantUserId, participantUserId),
          eq(absenceRequests.status, 'approved'),
          lte(absenceRequests.startDate, today),
          gte(absenceRequests.endDate, today),
        ))
        .orderBy(desc(absenceRequests.updatedAt))
        .limit(1),
    ]);

    let [activeShift, sessionRows, approvedLeaveRows] = await loadTodaySnapshot();

    const initialSession = sessionRows[0];
    const initialLeave = approvedLeaveRows[0];
    const needsSync = (() => {
      if (!activeShift || !activeShift.is_open_today) {
        return Boolean(
          initialSession
          && initialSession.wsStatus === 'planned'
          && initialSession.recordStatus === 'not_started'
          && !initialSession.checkInAt,
        );
      }
      if (initialLeave) return false;
      if (!initialSession) return true;
      if (initialSession.wsStatus === 'completed' || initialSession.recordStatus === 'completed' || initialSession.checkOutAt) {
        return false;
      }
      const targetStartMs = new Date(buildJakartaUtcTimestamp(today, activeShift.start_shift)).getTime();
      const targetEndMs = new Date(buildJakartaUtcTimestamp(today, activeShift.end_shift)).getTime();
      const targetPolicyJson = JSON.stringify(buildShiftPolicySnapshot(activeShift));
      const scheduleChanged = (
        initialSession.shiftId !== Number(activeShift.shift_id)
        || new Date(initialSession.startAtUtc).getTime() !== targetStartMs
        || new Date(initialSession.endAtUtc).getTime() !== targetEndMs
      );
      const metadataChanged = (
        scheduleChanged
        || initialSession.locationId !== Number(activeShift.location_id)
        || JSON.stringify(initialSession.policySnapshot) !== targetPolicyJson
      );
      if (initialSession.wsStatus === 'cancelled') {
        return targetEndMs > now.getTime() && scheduleChanged;
      }
      return metadataChanged;
    })();

    if (needsSync) {
      await ensureTodayWorkSessions(now, { participantUserIds: [participantUserId] });
      [activeShift, sessionRows, approvedLeaveRows] = await loadTodaySnapshot();
    }

    const session = sessionRows[0];
    const leave = approvedLeaveRows[0];
    const recordStatus = session?.recordStatus ?? null;
    const hasCheckIn = recordStatus === 'in_progress' || recordStatus === 'completed' || Boolean(session?.checkInAt);
    const hasCheckOut = recordStatus === 'completed' || Boolean(session?.checkOutAt);
    const isPresent = hasCheckIn && hasCheckOut;
    const hasTrail = isPresent || (hasCheckIn && recordStatus !== null);
    const isOpenToday = Boolean(activeShift?.is_open_today);

    let status: ParticipantTodayStatus = isOpenToday ? 'Belum Presensi' : 'Libur / Non Operasional';
    if (isPresent) {
      status = session?.isLate ? 'Hadir (Telat)' : 'Hadir';
    } else if (leave) {
      status = 'Izin';
    } else if (hasCheckIn) {
      status = 'Belum Presensi Pulang';
    } else if (recordStatus === 'absent') {
      status = 'Tidak Hadir';
    }

    const checkInWindowEval = isOpenToday && activeShift
      ? evaluateCheckInWindow({
        checkInAt: now,
        workDate: today,
        checkInOpenTime: activeShift.check_in_open_time,
        startShift: activeShift.start_shift,
        endShift: activeShift.end_shift,
      })
      : null;
    const checkInWindowOpen = Boolean(checkInWindowEval?.allowed);
    const checkInWindowStatus: 'open' | 'not_open' | 'closed' = !checkInWindowEval
      ? 'not_open'
      : checkInWindowEval.allowed
        ? 'open'
        : checkInWindowEval.code === 'CHECKIN_WINDOW_CLOSED'
          ? 'closed'
          : 'not_open';

    return {
      work_date: today,
      status,
      is_open_today: isOpenToday,
      check_in_window_open: checkInWindowOpen,
      check_in_window_status: checkInWindowStatus,
      active_shift: activeShift,
      check_in_at: hasTrail ? session?.checkInAt ?? null : null,
      check_out_at: hasTrail ? session?.checkOutAt ?? null : null,
      is_late: hasTrail ? Boolean(session?.isLate) : false,
      late_minutes: hasTrail ? Number(session?.lateMinutes ?? 0) : 0,
      late_seconds: hasTrail ? Number(session?.lateSeconds ?? 0) : 0,
      late_reason: hasTrail ? session?.lateReason ?? null : null,
      checkout_outside_radius: isPresent ? Boolean(session?.checkoutOutsideRadius) : false,
      leave_type: status === 'Izin' ? leave?.type ?? null : null,
      leave_reason: status === 'Izin' ? leave?.reason ?? null : null,
      check_in_photo_id: hasTrail ? session?.checkInPhotoId ?? null : null,
      check_out_photo_id: hasTrail ? session?.checkOutPhotoId ?? null : null,
    };
  },

  async getMonthlyCalendarAndHistory(participantUserId: number, monthParam?: string): Promise<{
    month: string;
    today: string;
    summary: ParticipantDashboardPayload['summary'];
    days: CalendarDayRecord[];
    history: ParticipantHistoryItem[];
  } | null> {
    const profile = await this.getParticipantProfile(participantUserId);
    if (!profile) return null;

    const month = resolveValidMonth(monthParam);
    const today = jakartaToday();
    const { startDate, endDate, daysInMonth } = getMonthDateRange(month);

    const [sessionRows, leaveRows, statusMetaRows, activeShift] = await Promise.all([
      db
        .select({
          workDate: workSessions.workDate,
          shiftName: shifts.namaShift,
          locationName: locations.alamat,
          recordStatus: attendanceRecords.status,
          isLate: attendanceRecords.isLate,
          lateMinutes: attendanceRecords.lateMinutes,
          lateSeconds: attendanceRecords.lateSeconds,
          lateReason: attendanceRecords.lateReason,
          checkoutOutsideRadius: attendanceRecords.checkoutOutsideRadius,
          checkInAt: sql<string | null>`COALESCE(max(${attendance.occurredAtServer}) filter (where ${attendance.type} = 'check_in'), ${attendanceRecords.effectiveCheckInAt})`,
          checkOutAt: sql<string | null>`COALESCE(max(${attendance.occurredAtServer}) filter (where ${attendance.type} = 'check_out'), ${attendanceRecords.effectiveCheckOutAt})`,
          checkInPhotoId: sql<string | null>`(max(${attendancePhotos.id}) filter (where ${attendance.type} = 'check_in' and ${attendancePhotos.status} = 'available' and ${attendancePhotos.deletedAt} is null))::text`,
          checkOutPhotoId: sql<string | null>`(max(${attendancePhotos.id}) filter (where ${attendance.type} = 'check_out' and ${attendancePhotos.status} = 'available' and ${attendancePhotos.deletedAt} is null))::text`,
        })
        .from(workSessions)
        .innerJoin(shifts, eq(shifts.id, workSessions.shiftId))
        .innerJoin(locations, eq(locations.id, workSessions.locationId))
        .leftJoin(attendanceRecords, eq(attendanceRecords.workSessionId, workSessions.id))
        .leftJoin(attendance, eq(attendance.attendanceRecordId, attendanceRecords.id))
        .leftJoin(attendancePhotos, eq(attendancePhotos.verificationId, attendance.verificationId))
        .where(and(
          eq(workSessions.participantUserId, participantUserId),
          gte(workSessions.workDate, startDate),
          lte(workSessions.workDate, endDate),
        ))
        .groupBy(
          workSessions.workDate,
          shifts.namaShift,
          locations.alamat,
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
          eq(absenceRequests.participantUserId, participantUserId),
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
        .where(eq(peserta.userId, participantUserId))
        .limit(1),
      StaffScheduleModel.findActiveShift(),
    ]);

    const statusMeta = statusMetaRows[0];
    const activityProfile = buildParticipantActivityProfile({
      startDate: profile.mulai_prakerin,
      endDate: profile.selesai_prakerin,
      today,
      userStatus: statusMeta?.userStatus ?? profile.account_status,
      placementStatus: statusMeta?.placementStatus ?? profile.placement_status,
      userUpdatedAt: statusMeta?.userUpdatedAt ?? today,
      statusEvents: [],
    });

    const sessionByDate = new Map<string, (typeof sessionRows)[number]>();
    for (const row of sessionRows) {
      if (!sessionByDate.has(row.workDate)) {
        sessionByDate.set(row.workDate, row);
      }
    }

    const days: CalendarDayRecord[] = [];
    const history: ParticipantHistoryItem[] = [];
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
        && date <= profile.selesai_prakerin,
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
        isBeforeStartDate: date < profile.mulai_prakerin,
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
        && date >= profile.mulai_prakerin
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

      if (status !== 'Tidak Ada Jadwal' && status !== 'Libur' && date <= today) {
        history.push({
          work_date: date,
          shift_name: session?.shiftName ?? '-',
          location_name: session?.locationName ?? '-',
          status,
          check_in_at: preserveAttendanceTrail ? session?.checkInAt ?? null : null,
          check_out_at: preserveAttendanceTrail ? session?.checkOutAt ?? null : null,
          is_late: preserveAttendanceTrail ? Boolean(session?.isLate) : false,
          late_minutes: preserveAttendanceTrail ? Number(session?.lateMinutes ?? 0) : 0,
          late_seconds: preserveAttendanceTrail ? Number(session?.lateSeconds ?? 0) : 0,
          late_reason: preserveAttendanceTrail ? session?.lateReason ?? null : null,
          checkout_outside_radius: status === 'Hadir' ? Boolean(session?.checkoutOutsideRadius) : false,
          leave_type: status === 'Izin' ? leave?.type ?? null : null,
          leave_reason: status === 'Izin' ? leave?.reason ?? null : null,
          check_in_photo_id: preserveAttendanceTrail ? session?.checkInPhotoId ?? null : null,
          check_out_photo_id: preserveAttendanceTrail ? session?.checkOutPhotoId ?? null : null,
          attendance_note: attendanceNote,
        });
      }
    }

    history.sort((a, b) => b.work_date.localeCompare(a.work_date));

    return { month, today, summary, days, history };
  },

  async getDashboardData(participantUserId: number, monthParam?: string): Promise<ParticipantDashboardPayload | null> {
    const profile = await this.getParticipantProfile(participantUserId);
    if (!profile) return null;

    const [todayState, missedCheckout, calendarData, leaveList] = await Promise.all([
      this.getTodayState(participantUserId),
      getParticipantEligibleMissedCheckout(participantUserId),
      this.getMonthlyCalendarAndHistory(participantUserId, monthParam),
      this.listLeaveRequests(participantUserId),
    ]);

    return {
      month: calendarData?.month ?? resolveValidMonth(monthParam),
      today_date: todayState.work_date,
      participant: profile,
      today: todayState,
      missedCheckout,
      summary: calendarData?.summary ?? { hadir: 0, izin: 0, tidakHadir: 0, belumPresensi: 0, totalTerjadwal: 0 },
      days: calendarData?.days ?? [],
      recentLeaves: leaveList.slice(0, 5),
    };
  },

  async getOwnedPhoto(participantUserId: number, photoId: number): Promise<{
    id: string;
    mime_type: string;
    private_storage_key: string;
  } | null> {
    const rows = await db
      .select({
        id: attendancePhotos.id,
        mimeType: attendancePhotos.mimeType,
        privateStorageKey: attendancePhotos.privateStorageKey,
      })
      .from(attendancePhotos)
      .where(and(
        eq(attendancePhotos.id, photoId),
        eq(attendancePhotos.userId, participantUserId),
        eq(attendancePhotos.status, 'available'),
        isNull(attendancePhotos.deletedAt),
      ))
      .limit(1);

    const row = rows[0];
    if (!row) return null;
    return {
      id: String(row.id),
      mime_type: row.mimeType,
      private_storage_key: row.privateStorageKey,
    };
  },

  async getOwnedLeaveDocument(participantUserId: number, leaveId: number): Promise<{
    id: string;
    mime_type: string;
    private_storage_key: string;
  } | null> {
    const rows = await db
      .select({
        id: attendanceDocuments.id,
        mimeType: attendanceDocuments.mimeType,
        privateStorageKey: attendanceDocuments.privateStorageKey,
      })
      .from(attendanceDocuments)
      .where(and(
        eq(attendanceDocuments.absenseRequestId, leaveId),
        eq(attendanceDocuments.ownerUserId, participantUserId),
      ))
      .limit(1);

    const row = rows[0];
    if (!row) return null;
    return {
      id: String(row.id),
      mime_type: row.mimeType,
      private_storage_key: row.privateStorageKey,
    };
  },

  async hasAttendanceToday(participantUserId: number): Promise<boolean> {
    const today = jakartaToday();
    const rows = await db
      .select({ id: workSessions.id })
      .from(workSessions)
      .innerJoin(attendanceRecords, eq(attendanceRecords.workSessionId, workSessions.id))
      .where(and(
        eq(workSessions.participantUserId, participantUserId),
        eq(workSessions.workDate, today),
        inArray(attendanceRecords.status, ['in_progress', 'completed']),
      ))
      .limit(1);

    return Boolean(rows[0]);
  },

  async getParticipantSchedules(participantUserId: number): Promise<{
    activeShift: ActiveShiftInfo | null;
    schedules: StaffScheduleRow[];
    summary: { total: number; active: number; inactive: number };
    currentMonth: string;
  } | null> {
    const profile = await this.getParticipantProfile(participantUserId);
    if (!profile) return null;

    const { schedules, activeShift } = await StaffScheduleModel.findAll(String(participantUserId));
    const active = schedules.filter((item) => item.shift_status === 'Aktif').length;
    return {
      activeShift,
      schedules,
      summary: {
        total: schedules.length,
        active,
        inactive: schedules.length - active,
      },
      currentMonth: jakartaToday().slice(0, 7),
    };
  },
};
