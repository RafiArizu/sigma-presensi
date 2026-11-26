import { and, asc, countDistinct, desc, eq, exists, gte, inArray, isNull, ne, not, notExists, sql } from 'drizzle-orm';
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

export type StaffDashboardStats = {
  metrics: { participants: number; checkedIn: number; notPresent: number; pendingRequests: number };
  attendance: Array<{ name: string; institution_type: string; institution_name: string; program_type: string; phone: string }>;
  absentParticipants: Array<{ name: string; institution_name: string; program_type: string; phone: string }>;
};

const today = sql`((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date)`;

const participantScope = (staffUserId: string) => db
  .select({ userId: peserta.userId })
  .from(peserta)
  .innerJoin(users, eq(users.id, peserta.userId))
  .innerJoin(placements, eq(placements.participantUserId, peserta.userId))
  .where(and(
    eq(placements.staffUserId, Number(staffUserId)),
    eq(placements.status, 'Aktif'),
    gte(peserta.selesaiPrakerin, today),
    isNull(placements.deletedAt),
    eq(users.role, 'peserta'),
    eq(users.status, 'active'),
    isNull(users.deletedAt),
    isNull(peserta.deletedAt),
  ));

export const StaffDashboardModel = {
  async getStats(staffUserId: string): Promise<StaffDashboardStats> {
    const scope = participantScope(staffUserId);
    const [participantCount, checkedInCount, absenceCount, correctionCount, attendanceRows, absentRows] = await Promise.all([
      db.select({ total: countDistinct(peserta.userId).mapWith(Number) }).from(peserta).innerJoin(users, eq(users.id, peserta.userId)).innerJoin(placements, eq(placements.participantUserId, peserta.userId)).where(and(
        eq(placements.staffUserId, Number(staffUserId)), eq(placements.status, 'Aktif'),
    gte(peserta.selesaiPrakerin, today), isNull(placements.deletedAt), eq(users.role, 'peserta'), eq(users.status, 'active'), isNull(users.deletedAt), isNull(peserta.deletedAt),
      )),
      db.select({ total: countDistinct(workSessions.participantUserId).mapWith(Number) }).from(attendance).innerJoin(attendanceRecords, eq(attendanceRecords.id, attendance.attendanceRecordId)).innerJoin(workSessions, eq(workSessions.id, attendanceRecords.workSessionId)).where(and(
        inArray(workSessions.participantUserId, scope), eq(workSessions.workDate, today), eq(attendance.type, 'check_in'),
      )),
      db.select({ total: countDistinct(absenceRequests.id).mapWith(Number) }).from(absenceRequests).where(and(
        inArray(absenceRequests.participantUserId, scope), eq(absenceRequests.status, 'pending'),
      )),
      db.select({ total: countDistinct(correctionRequests.id).mapWith(Number) }).from(correctionRequests).innerJoin(workSessions, eq(workSessions.id, correctionRequests.workSessionId)).where(and(
        inArray(workSessions.participantUserId, scope), eq(correctionRequests.status, 'pending'),
      )),
      db.selectDistinctOn([users.id], {
        name: peserta.namaLengkap,
        institution_type: peserta.jenisInstitutPendidikan,
        institution_name: peserta.namaInstitutPendidikan,
        program_type: peserta.jenisPrakerin,
        phone: peserta.noTelp,
      }).from(attendance)
        .innerJoin(attendanceRecords, eq(attendanceRecords.id, attendance.attendanceRecordId))
        .innerJoin(workSessions, eq(workSessions.id, attendanceRecords.workSessionId))
        .innerJoin(peserta, eq(peserta.userId, workSessions.participantUserId))
        .innerJoin(users, eq(users.id, peserta.userId))
        .where(and(inArray(workSessions.participantUserId, scope), eq(workSessions.workDate, today), eq(attendance.type, 'check_in')))
        .orderBy(asc(users.id), desc(attendance.occurredAtServer)),
      db.select({
        name: peserta.namaLengkap,
        institution_name: peserta.namaInstitutPendidikan,
        program_type: peserta.jenisPrakerin,
        phone: peserta.noTelp,
      }).from(peserta)
        .innerJoin(users, eq(users.id, peserta.userId))
        .innerJoin(placements, eq(placements.participantUserId, peserta.userId))
        .where(and(
          eq(placements.staffUserId, Number(staffUserId)), eq(placements.status, 'Aktif'),
    gte(peserta.selesaiPrakerin, today), isNull(placements.deletedAt),
          eq(users.role, 'peserta'), eq(users.status, 'active'), isNull(users.deletedAt), isNull(peserta.deletedAt),
          notExists(db.select({ id: attendance.id }).from(attendance)
            .innerJoin(attendanceRecords, eq(attendanceRecords.id, attendance.attendanceRecordId))
            .innerJoin(workSessions, eq(workSessions.id, attendanceRecords.workSessionId))
            .where(and(eq(workSessions.participantUserId, peserta.userId), eq(workSessions.workDate, today), eq(attendance.type, 'check_in')))),
        )).orderBy(asc(peserta.namaLengkap)),
    ]);

    const participants = Number(participantCount[0]?.total ?? 0);
    const checkedIn = Number(checkedInCount[0]?.total ?? 0);
    return {
      metrics: {
        participants,
        checkedIn,
        notPresent: participants - checkedIn,
        pendingRequests: Number(absenceCount[0]?.total ?? 0) + Number(correctionCount[0]?.total ?? 0),
      },
      attendance: attendanceRows,
      absentParticipants: absentRows,
    };
  },
};


