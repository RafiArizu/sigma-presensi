import { and, asc, countDistinct, desc, eq, gte, inArray, isNull, lte, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import {
  absenseRequestInSigmaPresensi as absenceRequests,
  attendanceInSigmaPresensi as attendance,
  attendanceRecordsInSigmaPresensi as attendanceRecords,
  correctionRequestInSigmaPresensi as correctionRequests,
  pesertaInSigmaPresensi as peserta,
  placementsInSigmaPresensi as placements,
  usersInSigmaPresensi as users,
  workSessionsInSigmaPresensi as workSessions,
} from '../db/schema/schema.js';
import { StaffScheduleModel, type ActiveShiftInfo } from './StaffScheduleModel.js';
import { ensureTodayWorkSessions } from '../services/DailyWorkSession.service.js';

export type TodayParticipantStatus =
  | 'Hadir'
  | 'Hadir (Telat)'
  | 'Belum Presensi Pulang'
  | 'Izin'
  | 'Tidak Hadir'
  | 'Belum Presensi';

export type TodayParticipantAttendance = {
  participant_user_id: string;
  name: string;
  user_name: string;
  institution_type: string;
  institution_name: string;
  program_type: string;
  phone: string;
  status: TodayParticipantStatus;
  is_late: boolean;
  late_minutes: number;
  late_reason: string | null;
  leave_type: string | null;
  leave_reason: string | null;
  check_in_at: string | null;
  check_out_at: string | null;
  checkout_outside_radius: boolean;
};

export type StaffDashboardStats = {
  metrics: { participants: number; checkedIn: number; notPresent: number; pendingRequests: number };
  attendance: Array<{ name: string; institution_type: string; institution_name: string; program_type: string; phone: string }>;
  absentParticipants: Array<{ name: string; institution_name: string; program_type: string; phone: string }>;
  todayParticipants: TodayParticipantAttendance[];
  activeShift: ActiveShiftInfo | null;
  attendanceSystemActive: boolean;
  attendanceOpenToday: boolean;
};

const today = sql`((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date)`;

const activeParticipantWhere = () => and(
  eq(placements.status, 'Aktif'),
  lte(peserta.mulaiPrakerin, today),
  gte(peserta.selesaiPrakerin, today),
  isNull(placements.deletedAt),
  eq(users.role, 'peserta'),
  eq(users.status, 'active'),
  isNull(users.deletedAt),
  isNull(peserta.deletedAt),
);

const participantScope = () => db
  .select({ userId: peserta.userId })
  .from(peserta)
  .innerJoin(users, eq(users.id, peserta.userId))
  .innerJoin(placements, eq(placements.participantUserId, peserta.userId))
  .where(activeParticipantWhere());

export const StaffDashboardModel = {
  async getStats(_staffUserId: string): Promise<StaffDashboardStats> {
    await ensureTodayWorkSessions();
    const scope = participantScope();
    const [participantRows, todaySessionRows, todayLeaveRows, absenceCount, correctionCount, activeShift] = await Promise.all([
      db
        .selectDistinctOn([peserta.userId], {
          userId: peserta.userId,
          name: peserta.namaLengkap,
          userName: users.userName,
          institutionType: peserta.jenisInstitutPendidikan,
          institutionName: peserta.namaInstitutPendidikan,
          programType: peserta.jenisPrakerin,
          phone: peserta.noTelp,
        })
        .from(peserta)
        .innerJoin(users, eq(users.id, peserta.userId))
        .innerJoin(placements, eq(placements.participantUserId, peserta.userId))
        .where(activeParticipantWhere())
        .orderBy(asc(peserta.userId), desc(placements.createdAt)),
      db
        .select({
          participantUserId: workSessions.participantUserId,
          recordStatus: attendanceRecords.status,
          isLate: attendanceRecords.isLate,
          lateMinutes: attendanceRecords.lateMinutes,
          lateReason: attendanceRecords.lateReason,
          checkoutOutsideRadius: attendanceRecords.checkoutOutsideRadius,
          checkInAt: sql<string | null>`COALESCE(max(${attendance.occurredAtServer}) filter (where ${attendance.type} = 'check_in'), ${attendanceRecords.effectiveCheckInAt})`,
          checkOutAt: sql<string | null>`COALESCE(max(${attendance.occurredAtServer}) filter (where ${attendance.type} = 'check_out'), ${attendanceRecords.effectiveCheckOutAt})`,
        })
        .from(workSessions)
        .leftJoin(attendanceRecords, eq(attendanceRecords.workSessionId, workSessions.id))
        .leftJoin(attendance, eq(attendance.attendanceRecordId, attendanceRecords.id))
        .where(and(inArray(workSessions.participantUserId, scope), eq(workSessions.workDate, today)))
        .groupBy(
          workSessions.participantUserId,
          attendanceRecords.status,
          attendanceRecords.isLate,
          attendanceRecords.lateMinutes,
          attendanceRecords.lateReason,
          attendanceRecords.checkoutOutsideRadius,
          attendanceRecords.effectiveCheckInAt,
          attendanceRecords.effectiveCheckOutAt,
        ),
      db
        .select({
          participantUserId: absenceRequests.participantUserId,
          type: absenceRequests.type,
          reason: absenceRequests.reason,
        })
        .from(absenceRequests)
        .where(and(
          inArray(absenceRequests.participantUserId, scope),
          eq(absenceRequests.status, 'approved'),
          lte(absenceRequests.startDate, today),
          gte(absenceRequests.endDate, today),
        ))
        .orderBy(desc(absenceRequests.updatedAt)),
      db.select({ total: countDistinct(absenceRequests.id).mapWith(Number) }).from(absenceRequests).where(and(
        inArray(absenceRequests.participantUserId, scope), eq(absenceRequests.status, 'pending'),
      )),
      db.select({ total: countDistinct(correctionRequests.id).mapWith(Number) }).from(correctionRequests).innerJoin(workSessions, eq(workSessions.id, correctionRequests.workSessionId)).where(and(
        inArray(workSessions.participantUserId, scope), eq(correctionRequests.status, 'pending'),
      )),
      StaffScheduleModel.findActiveShift(),
    ]);

    const sessionMap = new Map<number, (typeof todaySessionRows)[number]>();
    for (const row of todaySessionRows) {
      if (!sessionMap.has(row.participantUserId)) {
        sessionMap.set(row.participantUserId, row);
      }
    }

    const leaveMap = new Map<number, (typeof todayLeaveRows)[number]>();
    for (const row of todayLeaveRows) {
      if (!leaveMap.has(row.participantUserId)) {
        leaveMap.set(row.participantUserId, row);
      }
    }

    const sortedParticipants = [...participantRows].sort((a, b) => (
      a.name.localeCompare(b.name, 'id', { sensitivity: 'base' })
    ));

    const todayParticipants: TodayParticipantAttendance[] = sortedParticipants.map((participant) => {
      const session = sessionMap.get(participant.userId);
      const leave = leaveMap.get(participant.userId);
      const recordStatus = session?.recordStatus ?? null;
      const hasCheckIn = recordStatus === 'in_progress' || recordStatus === 'completed' || Boolean(session?.checkInAt);
      const hasCheckOut = recordStatus === 'completed' || Boolean(session?.checkOutAt);
      const isPresent = hasCheckIn && hasCheckOut;
      const hasTrail = isPresent || (hasCheckIn && recordStatus !== null);

      let status: TodayParticipantStatus = 'Belum Presensi';
      if (isPresent) {
        status = session?.isLate ? 'Hadir (Telat)' : 'Hadir';
      } else if (leave) {
        status = 'Izin';
      } else if (hasCheckIn) {
        status = 'Belum Presensi Pulang';
      } else if (recordStatus === 'absent') {
        status = 'Tidak Hadir';
      }

      return {
        participant_user_id: String(participant.userId),
        name: participant.name,
        user_name: participant.userName,
        institution_type: participant.institutionType,
        institution_name: participant.institutionName,
        program_type: participant.programType,
        phone: participant.phone,
        status,
        is_late: hasTrail ? Boolean(session?.isLate) : false,
        late_minutes: hasTrail ? Number(session?.lateMinutes ?? 0) : 0,
        late_reason: hasTrail ? session?.lateReason ?? null : null,
        leave_type: status === 'Izin' ? leave?.type ?? null : null,
        leave_reason: status === 'Izin' ? leave?.reason ?? null : null,
        check_in_at: hasTrail ? session?.checkInAt ?? null : null,
        check_out_at: hasTrail ? session?.checkOutAt ?? null : null,
        checkout_outside_radius: isPresent ? Boolean(session?.checkoutOutsideRadius) : false,
      };
    });

    const presentParticipants = todayParticipants.filter((item) => item.status === 'Hadir' || item.status === 'Hadir (Telat)');
    const pendingParticipants = todayParticipants.filter((item) => item.status === 'Belum Presensi' || item.status === 'Belum Presensi Pulang');

    const participants = todayParticipants.length;
    const checkedIn = presentParticipants.length;

    return {
      metrics: {
        participants,
        checkedIn,
        notPresent: participants - checkedIn,
        pendingRequests: Number(absenceCount[0]?.total ?? 0) + Number(correctionCount[0]?.total ?? 0),
      },
      attendance: presentParticipants.map((item) => ({
        name: item.name,
        institution_type: item.institution_type,
        institution_name: item.institution_name,
        program_type: item.program_type,
        phone: item.phone,
      })),
      absentParticipants: pendingParticipants.map((item) => ({
        name: item.name,
        institution_name: item.institution_name,
        program_type: item.program_type,
        phone: item.phone,
      })),
      todayParticipants,
      activeShift,
      attendanceSystemActive: Boolean(activeShift),
      attendanceOpenToday: Boolean(activeShift?.is_open_today),
    };
  },
};
