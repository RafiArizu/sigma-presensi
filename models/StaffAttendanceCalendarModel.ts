import { and, asc, eq, gte, isNull, lte, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import {
  absenseRequestInSigmaPresensi as absenceRequests,
  attendanceInSigmaPresensi as attendance,
  attendanceRecordsInSigmaPresensi as attendanceRecords,
  pesertaInSigmaPresensi as peserta,
  placementsInSigmaPresensi as placements,
  usersInSigmaPresensi as users,
  workSessionsInSigmaPresensi as workSessions,
} from '../db/schema/schema.js';

export type CalendarDayStatus = 'Hadir' | 'Izin' | 'Tidak Hadir' | 'Belum Presensi' | 'Tidak Ada Jadwal';

export type CalendarParticipantOption = {
  participant_user_id: string;
  name: string;
  user_name: string;
  institution_type: string;
  institution_name: string;
  program_type: string;
  start_date: string;
  end_date: string;
};

export type CalendarDayRecord = {
  date: string;
  day: number;
  status: CalendarDayStatus;
  check_in_at: string | null;
  check_out_at: string | null;
  leave_type: string | null;
  leave_reason: string | null;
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

export function jakartaTodayDate(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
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

function managedParticipantFilter() {
  return and(
    isNull(placements.deletedAt),
    isNull(peserta.deletedAt),
    eq(users.role, 'peserta'),
    eq(users.status, 'active'),
    isNull(users.deletedAt),
  );
}

export const StaffAttendanceCalendarModel = {
  async listManagedParticipants(): Promise<CalendarParticipantOption[]> {
    const rows = await db
      .selectDistinct({
        userId: peserta.userId,
        name: peserta.namaLengkap,
        userName: users.userName,
        institutionType: peserta.jenisInstitutPendidikan,
        institutionName: peserta.namaInstitutPendidikan,
        programType: peserta.jenisPrakerin,
        startDate: peserta.mulaiPrakerin,
        endDate: peserta.selesaiPrakerin,
      })
      .from(peserta)
      .innerJoin(placements, eq(placements.participantUserId, peserta.userId))
      .innerJoin(users, eq(users.id, peserta.userId))
      .where(managedParticipantFilter())
      .orderBy(asc(peserta.namaLengkap));

    return rows.map((row) => ({
      participant_user_id: String(row.userId),
      name: row.name,
      user_name: row.userName,
      institution_type: row.institutionType,
      institution_name: row.institutionName,
      program_type: row.programType,
      start_date: row.startDate,
      end_date: row.endDate,
    }));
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

    const selectedParticipant = participantUserId !== null
      ? participants.find((item) => item.participant_user_id === String(participantUserId)) ?? null
      : participants[0] ?? null;

    if (!selectedParticipant) return null;

    const targetUserId = Number(selectedParticipant.participant_user_id);

    const [sessionRows, leaveRows] = await Promise.all([
      db
        .select({
          workDate: workSessions.workDate,
          recordStatus: attendanceRecords.status,
          checkInAt: sql<string | null>`max(${attendance.occurredAtServer}) filter (where ${attendance.type} = 'check_in')`,
          checkOutAt: sql<string | null>`max(${attendance.occurredAtServer}) filter (where ${attendance.type} = 'check_out')`,
        })
        .from(workSessions)
        .leftJoin(attendanceRecords, eq(attendanceRecords.workSessionId, workSessions.id))
        .leftJoin(attendance, eq(attendance.attendanceRecordId, attendanceRecords.id))
        .where(and(
          eq(workSessions.participantUserId, targetUserId),
          gte(workSessions.workDate, startDate),
          lte(workSessions.workDate, endDate),
        ))
        .groupBy(workSessions.workDate, attendanceRecords.status),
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
    ]);

    const sessionByDate = new Map<string, {
      recordStatus: string | null;
      checkInAt: string | null;
      checkOutAt: string | null;
    }>();

    for (const row of sessionRows) {
      const existing = sessionByDate.get(row.workDate);
      if (!existing || (!existing.checkInAt && row.checkInAt)) {
        sessionByDate.set(row.workDate, {
          recordStatus: row.recordStatus,
          checkInAt: row.checkInAt,
          checkOutAt: row.checkOutAt,
        });
      }
    }

    const days: CalendarDayRecord[] = [];
    const summary = { hadir: 0, izin: 0, tidakHadir: 0, belumPresensi: 0, totalTerjadwal: 0 };

    for (let day = 1; day <= daysInMonth; day += 1) {
      const date = `${month}-${String(day).padStart(2, '0')}`;
      const session = sessionByDate.get(date);
      const leave = leaveRows.find((item) => item.startDate <= date && item.endDate >= date);

      let status: CalendarDayStatus = 'Tidak Ada Jadwal';
      if (session?.checkInAt) {
        status = 'Hadir';
        summary.hadir += 1;
        summary.totalTerjadwal += 1;
      } else if (leave) {
        status = 'Izin';
        summary.izin += 1;
        summary.totalTerjadwal += 1;
      } else if (session) {
        summary.totalTerjadwal += 1;
        if (session.recordStatus === 'absent' || date < today) {
          status = 'Tidak Hadir';
          summary.tidakHadir += 1;
        } else {
          status = 'Belum Presensi';
          summary.belumPresensi += 1;
        }
      }

      days.push({
        date,
        day,
        status,
        check_in_at: session?.checkInAt ?? null,
        check_out_at: session?.checkOutAt ?? null,
        leave_type: leave?.type ?? null,
        leave_reason: leave?.reason ?? null,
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
