import { and, asc, desc, eq, gte, isNull, lte, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import {
  attendanceInSigmaPresensi as attendance,
  attendanceRecordsInSigmaPresensi as attendanceRecords,
  pesertaInSigmaPresensi as peserta,
  placementsInSigmaPresensi as placements,
  usersInSigmaPresensi as users,
  workSessionsInSigmaPresensi as workSessions,
} from '../db/schema/schema.js';

export type RecapRow = {
  work_date: string;
  participant_name: string;
  institution_type: string;
  institution_name: string;
  program_type: string;
  check_in_at: string | null;
  check_out_at: string | null;
  attendance_status: 'Hadir' | 'Tidak Hadir' | 'Belum Presensi';
};

export type RecapSort = 'work_date' | 'participant_name' | 'institution_name' | 'program_type';
export type RecapSortOrder = 'asc' | 'desc';

export const StaffPeriodRecapModel = {
  async findRows(staffId: number, startDate: string, endDate: string, sortBy: RecapSort = 'work_date', sortOrder: RecapSortOrder = 'desc'): Promise<RecapRow[]> {
    const participantScope = db.$with('participant_scope').as(
      db.selectDistinct({
        userId: peserta.userId,
        participantName: peserta.namaLengkap,
        institutionType: peserta.jenisInstitutPendidikan,
        institutionName: peserta.namaInstitutPendidikan,
        programType: peserta.jenisPrakerin,
      })
        .from(peserta)
        .innerJoin(placements, eq(placements.participantUserId, peserta.userId))
        .innerJoin(users, eq(users.id, peserta.userId))
        .where(and(
          eq(placements.staffUserId, staffId),
          eq(placements.status, 'Aktif'),
          isNull(placements.deletedAt),
          isNull(peserta.deletedAt),
          eq(users.role, 'peserta'),
          eq(users.status, 'active'),
          isNull(users.deletedAt),
        )),
    );

    const daily = db.$with('daily').as(
      db.select({
        workDate: workSessions.workDate,
        participantName: participantScope.participantName,
        institutionType: participantScope.institutionType,
        institutionName: participantScope.institutionName,
        programType: participantScope.programType,
        checkInAt: sql<string | null>`max(${attendance.occurredAtServer}) filter (where ${attendance.type} = 'check_in')`.as('check_in_at'),
        checkOutAt: sql<string | null>`max(${attendance.occurredAtServer}) filter (where ${attendance.type} = 'check_out')`.as('check_out_at'),
        recordStatus: attendanceRecords.status,
      })
        .from(workSessions)
        .innerJoin(participantScope, eq(participantScope.userId, workSessions.participantUserId))
        .leftJoin(attendanceRecords, eq(attendanceRecords.workSessionId, workSessions.id))
        .leftJoin(attendance, eq(attendance.attendanceRecordId, attendanceRecords.id))
        .where(and(gte(workSessions.workDate, startDate), lte(workSessions.workDate, endDate)))
        .groupBy(
          workSessions.workDate,
          participantScope.participantName,
          participantScope.institutionType,
          participantScope.institutionName,
          participantScope.programType,
          attendanceRecords.status,
        ),
    );

    const sortColumn = {
      work_date: daily.workDate,
      participant_name: daily.participantName,
      institution_name: daily.institutionName,
      program_type: daily.programType,
    }[sortBy];
    const order = sortOrder === 'asc' ? asc(sortColumn) : desc(sortColumn);

    const rows = await db
      .with(participantScope, daily)
      .select({
        work_date: daily.workDate,
        participant_name: daily.participantName,
        institution_type: daily.institutionType,
        institution_name: daily.institutionName,
        program_type: daily.programType,
        check_in_at: daily.checkInAt,
        check_out_at: daily.checkOutAt,
        attendance_status: sql<'Hadir' | 'Tidak Hadir' | 'Belum Presensi'>`
          case
            when ${daily.checkInAt} is not null then 'Hadir'
            when ${daily.recordStatus} = 'absent' then 'Tidak Hadir'
            else 'Belum Presensi'
          end
        `,
      })
      .from(daily)
      .orderBy(order, asc(daily.participantName), desc(daily.workDate));

    return rows as RecapRow[];
  },
};

