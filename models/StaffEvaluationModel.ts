import { and, asc, desc, eq, gte, isNull, lte, ne, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { db } from '../db/client.js';
import {
  absenseRequestInSigmaPresensi as absenceRequests,
  attendanceInSigmaPresensi as attendance,
  attendanceRecordsInSigmaPresensi as attendanceRecords,
  participantEvaluationsInSigmaPresensi as participantEvaluations,
  pesertaInSigmaPresensi as peserta,
  placementsInSigmaPresensi as placements,
  usersInSigmaPresensi as users,
  workSessionsInSigmaPresensi as workSessions,
} from '../db/schema/schema.js';
import { resolveCalendarDayStatus } from './StaffAttendanceCalendarModel.js';
import { jakartaToday } from '../services/accountCredentials.js';

export type EvaluationType = 'periodic' | 'final';
export type EvaluationSortOrder = 'average_desc' | 'name_asc' | 'updated_desc';

export const EVALUATION_SCORE_KEYS = [
  'kehadiran',
  'disiplin',
  'skill_teknis',
  'komunikasi',
  'inisiatif',
  'kerjasama',
  'problem_solving',
  'sikap_kerja',
  'hasil_kerja',
] as const;

export type EvaluationScoreKey = (typeof EVALUATION_SCORE_KEYS)[number];
export type EvaluationScores = Record<EvaluationScoreKey, number>;

export type ParticipantEvaluationItem = EvaluationScores & {
  id: string;
  placement_id: string;
  participant_user_id: string;
  participant_name: string;
  user_name: string;
  institution_name: string;
  institution_type: string;
  program_type: string;
  jurusan: string | null;
  divisi: string | null;
  start_date: string;
  end_date: string;
  placement_status: 'Aktif' | 'Selesai';
  evaluator_user_id: string;
  evaluator_name: string;
  evaluation_type: EvaluationType;
  period_month: string | null;
  average_score: number;
  posisi_sesuai: string | null;
  catatan: string | null;
  created_at: string;
  updated_at: string;
};

export type PlacementEvaluationTarget = {
  placement_id: string;
  participant_user_id: string;
  participant_name: string;
  institution_name: string;
  program_type: string;
  jurusan: string | null;
  divisi: string | null;
  start_date: string;
  end_date: string;
  placement_status: 'Aktif' | 'Selesai';
};

export type AttendanceSuggestionSummary = {
  total_sessions: number;
  present_days: number;
  on_time_days: number;
  late_days: number;
  leave_days: number;
  absent_days: number;
  attendance_rate: number | null;
  on_time_rate: number | null;
  suggested_kehadiran: number;
  suggested_disiplin: number;
  range_start: string;
  range_end: string;
};

export function computeAverageScore(scores: EvaluationScores): string {
  const total = EVALUATION_SCORE_KEYS.reduce((sum, key) => sum + Number(scores[key]), 0);
  return (total / EVALUATION_SCORE_KEYS.length).toFixed(2);
}

export function suggestAttendanceAndDisciplineScores(stats: {
  totalSessions: number;
  presentDays: number;
  onTimeDays: number;
}): {
  attendanceRate: number | null;
  onTimeRate: number | null;
  suggestedKehadiran: number;
  suggestedDisiplin: number;
} {
  if (stats.totalSessions <= 0) {
    return {
      attendanceRate: null,
      onTimeRate: null,
      suggestedKehadiran: 3,
      suggestedDisiplin: 3,
    };
  }

  const attendanceRate = Math.round((stats.presentDays / stats.totalSessions) * 100);
  let suggestedKehadiran = 1;
  if (attendanceRate >= 95) suggestedKehadiran = 5;
  else if (attendanceRate >= 85) suggestedKehadiran = 4;
  else if (attendanceRate >= 75) suggestedKehadiran = 3;
  else if (attendanceRate >= 60) suggestedKehadiran = 2;

  if (stats.presentDays <= 0) {
    return {
      attendanceRate,
      onTimeRate: null,
      suggestedKehadiran,
      suggestedDisiplin: 1,
    };
  }

  const onTimeRate = Math.round((stats.onTimeDays / stats.presentDays) * 100);
  let suggestedDisiplin = 1;
  if (onTimeRate >= 95) suggestedDisiplin = 5;
  else if (onTimeRate >= 85) suggestedDisiplin = 4;
  else if (onTimeRate >= 70) suggestedDisiplin = 3;
  else if (onTimeRate >= 50) suggestedDisiplin = 2;

  return {
    attendanceRate,
    onTimeRate,
    suggestedKehadiran,
    suggestedDisiplin,
  };
}

export function computeEvaluationDateRange(input: {
  evaluationType: EvaluationType;
  startDate: string;
  endDate: string;
  today: string;
  periodMonth?: string | null;
}): { rangeStart: string; rangeEnd: string } {
  if (input.evaluationType === 'periodic' && input.periodMonth) {
    const [yearStr, monthStr] = input.periodMonth.split('-');
    const year = Number(yearStr);
    const month = Number(monthStr);
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const monthStart = `${input.periodMonth}-01`;
    const monthEnd = `${input.periodMonth}-${String(lastDay).padStart(2, '0')}`;
    const rangeStart = monthStart > input.startDate ? monthStart : input.startDate;
    const boundedEnd = monthEnd < input.endDate ? monthEnd : input.endDate;
    const rangeEnd = boundedEnd < input.today ? boundedEnd : input.today;
    return { rangeStart, rangeEnd };
  }

  return {
    rangeStart: input.startDate,
    rangeEnd: input.endDate < input.today ? input.endDate : input.today,
  };
}

const evaluatorUsers = alias(users, 'evaluator_users');

const evaluationSelection = {
  id: participantEvaluations.id,
  placement_id: participantEvaluations.placementId,
  participant_user_id: participantEvaluations.participantUserId,
  participant_name: peserta.namaLengkap,
  user_name: users.userName,
  institution_name: peserta.namaInstitutPendidikan,
  institution_type: peserta.jenisInstitutPendidikan,
  program_type: peserta.jenisPrakerin,
  jurusan: peserta.jurusan,
  divisi: peserta.divisi,
  start_date: peserta.mulaiPrakerin,
  end_date: peserta.selesaiPrakerin,
  placement_status: sql<'Aktif' | 'Selesai'>`CASE WHEN ${placements.status} = 'Aktif' AND ${peserta.mulaiPrakerin} <= ((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date) AND ${peserta.selesaiPrakerin} >= ((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date) THEN 'Aktif' ELSE 'Selesai' END`,
  evaluator_user_id: participantEvaluations.evaluatorUserId,
  evaluator_name: sql<string>`COALESCE(${evaluatorUsers.namaAkun}, ${evaluatorUsers.userName})`,
  evaluation_type: participantEvaluations.evaluationType,
  period_month: participantEvaluations.periodMonth,
  kehadiran: participantEvaluations.kehadiran,
  disiplin: participantEvaluations.disiplin,
  skill_teknis: participantEvaluations.skillTeknis,
  komunikasi: participantEvaluations.komunikasi,
  inisiatif: participantEvaluations.inisiatif,
  kerjasama: participantEvaluations.kerjasama,
  problem_solving: participantEvaluations.problemSolving,
  sikap_kerja: participantEvaluations.sikapKerja,
  hasil_kerja: participantEvaluations.hasilKerja,
  average_score: participantEvaluations.averageScore,
  posisi_sesuai: participantEvaluations.posisiSesuai,
  catatan: participantEvaluations.catatan,
  created_at: participantEvaluations.createdAt,
  updated_at: participantEvaluations.updatedAt,
};

function toEvaluationItem(row: {
  id: number;
  placement_id: bigint;
  participant_user_id: number;
  participant_name: string;
  user_name: string;
  institution_name: string;
  institution_type: string;
  program_type: string;
  jurusan: string | null;
  divisi: string | null;
  start_date: string;
  end_date: string;
  placement_status: 'Aktif' | 'Selesai';
  evaluator_user_id: number;
  evaluator_name: string;
  evaluation_type: string;
  period_month: string | null;
  kehadiran: number;
  disiplin: number;
  skill_teknis: number;
  komunikasi: number;
  inisiatif: number;
  kerjasama: number;
  problem_solving: number;
  sikap_kerja: number;
  hasil_kerja: number;
  average_score: string;
  posisi_sesuai: string | null;
  catatan: string | null;
  created_at: string;
  updated_at: string;
}): ParticipantEvaluationItem {
  return {
    id: String(row.id),
    placement_id: String(row.placement_id),
    participant_user_id: String(row.participant_user_id),
    participant_name: row.participant_name,
    user_name: row.user_name,
    institution_name: row.institution_name,
    institution_type: row.institution_type,
    program_type: row.program_type,
    jurusan: row.jurusan ?? null,
    divisi: row.divisi ?? null,
    start_date: row.start_date,
    end_date: row.end_date,
    placement_status: row.placement_status,
    evaluator_user_id: String(row.evaluator_user_id),
    evaluator_name: row.evaluator_name,
    evaluation_type: row.evaluation_type as EvaluationType,
    period_month: row.period_month ?? null,
    kehadiran: Number(row.kehadiran),
    disiplin: Number(row.disiplin),
    skill_teknis: Number(row.skill_teknis),
    komunikasi: Number(row.komunikasi),
    inisiatif: Number(row.inisiatif),
    kerjasama: Number(row.kerjasama),
    problem_solving: Number(row.problem_solving),
    sikap_kerja: Number(row.sikap_kerja),
    hasil_kerja: Number(row.hasil_kerja),
    average_score: Number(row.average_score),
    posisi_sesuai: row.posisi_sesuai ?? null,
    catatan: row.catatan ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export const StaffEvaluationModel = {
  async list(filters: {
    type?: 'all' | EvaluationType;
    month?: string;
    divisi?: string;
    institution?: string;
    search?: string;
    sort?: EvaluationSortOrder;
  } = {}): Promise<ParticipantEvaluationItem[]> {
    const conditions = [
      isNull(participantEvaluations.deletedAt),
      isNull(placements.deletedAt),
      isNull(peserta.deletedAt),
      isNull(users.deletedAt),
      eq(users.role, 'peserta'),
    ];

    if (filters.type && filters.type !== 'all') {
      conditions.push(eq(participantEvaluations.evaluationType, filters.type));
    }
    if (filters.month) {
      conditions.push(eq(participantEvaluations.periodMonth, filters.month));
    }
    if (filters.divisi) {
      conditions.push(sql`lower(coalesce(${peserta.divisi}::text, '')) = lower(${filters.divisi})`);
    }
    if (filters.institution) {
      conditions.push(sql`lower(${peserta.namaInstitutPendidikan}) = lower(${filters.institution})`);
    }

    const orderClause = filters.sort === 'name_asc'
      ? [asc(peserta.namaLengkap), desc(participantEvaluations.updatedAt)]
      : filters.sort === 'updated_desc'
        ? [desc(participantEvaluations.updatedAt), desc(participantEvaluations.id)]
        : [desc(participantEvaluations.averageScore), asc(peserta.namaLengkap), desc(participantEvaluations.id)];

    const rows = await db
      .select(evaluationSelection)
      .from(participantEvaluations)
      .innerJoin(placements, eq(placements.id, participantEvaluations.placementId))
      .innerJoin(peserta, eq(peserta.userId, participantEvaluations.participantUserId))
      .innerJoin(users, eq(users.id, participantEvaluations.participantUserId))
      .innerJoin(evaluatorUsers, eq(evaluatorUsers.id, participantEvaluations.evaluatorUserId))
      .where(and(...conditions))
      .orderBy(...orderClause);

    const mapped = rows.map(toEvaluationItem);
    const searchQuery = filters.search?.trim().toLowerCase() ?? '';
    if (!searchQuery) return mapped;

    return mapped.filter((item) => (
      `${item.participant_name} ${item.institution_name} ${item.jurusan ?? ''} ${item.divisi ?? ''} ${item.posisi_sesuai ?? ''}`
        .toLowerCase()
        .includes(searchQuery)
    ));
  },

  async findById(evaluationId: string): Promise<ParticipantEvaluationItem | null> {
    if (!/^\d+$/.test(evaluationId)) return null;
    const rows = await db
      .select(evaluationSelection)
      .from(participantEvaluations)
      .innerJoin(placements, eq(placements.id, participantEvaluations.placementId))
      .innerJoin(peserta, eq(peserta.userId, participantEvaluations.participantUserId))
      .innerJoin(users, eq(users.id, participantEvaluations.participantUserId))
      .innerJoin(evaluatorUsers, eq(evaluatorUsers.id, participantEvaluations.evaluatorUserId))
      .where(and(
        eq(participantEvaluations.id, Number(evaluationId)),
        isNull(participantEvaluations.deletedAt),
        isNull(placements.deletedAt),
        isNull(peserta.deletedAt),
        isNull(users.deletedAt),
      ))
      .limit(1);

    return rows[0] ? toEvaluationItem(rows[0]) : null;
  },

  async findPlacementTarget(placementId: string): Promise<PlacementEvaluationTarget | null> {
    if (!/^\d+$/.test(placementId)) return null;
    const rows = await db
      .select({
        placement_id: placements.id,
        participant_user_id: placements.participantUserId,
        participant_name: peserta.namaLengkap,
        institution_name: peserta.namaInstitutPendidikan,
        program_type: peserta.jenisPrakerin,
        jurusan: peserta.jurusan,
        divisi: peserta.divisi,
        start_date: peserta.mulaiPrakerin,
        end_date: peserta.selesaiPrakerin,
        placement_status: sql<'Aktif' | 'Selesai'>`CASE WHEN ${placements.status} = 'Aktif' AND ${peserta.mulaiPrakerin} <= ((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date) AND ${peserta.selesaiPrakerin} >= ((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date) THEN 'Aktif' ELSE 'Selesai' END`,
      })
      .from(placements)
      .innerJoin(peserta, eq(peserta.userId, placements.participantUserId))
      .innerJoin(users, eq(users.id, placements.participantUserId))
      .where(and(
        eq(placements.id, BigInt(placementId)),
        isNull(placements.deletedAt),
        isNull(peserta.deletedAt),
        isNull(users.deletedAt),
        eq(users.role, 'peserta'),
      ))
      .limit(1);

    const row = rows[0];
    if (!row) return null;

    return {
      placement_id: String(row.placement_id),
      participant_user_id: String(row.participant_user_id),
      participant_name: row.participant_name,
      institution_name: row.institution_name,
      program_type: row.program_type,
      jurusan: row.jurusan ?? null,
      divisi: row.divisi ?? null,
      start_date: row.start_date,
      end_date: row.end_date,
      placement_status: row.placement_status,
    };
  },

  async hasDuplicateActiveEvaluation(input: {
    placementId: string;
    evaluationType: EvaluationType;
    periodMonth: string | null;
    excludeId?: string;
  }): Promise<boolean> {
    const conditions = [
      eq(participantEvaluations.placementId, BigInt(input.placementId)),
      eq(participantEvaluations.evaluationType, input.evaluationType),
      isNull(participantEvaluations.deletedAt),
    ];

    if (input.evaluationType === 'periodic' && input.periodMonth) {
      conditions.push(eq(participantEvaluations.periodMonth, input.periodMonth));
    }
    if (input.excludeId && /^\d+$/.test(input.excludeId)) {
      conditions.push(ne(participantEvaluations.id, Number(input.excludeId)));
    }

    const existing = await db
      .select({ id: participantEvaluations.id })
      .from(participantEvaluations)
      .where(and(...conditions))
      .limit(1);

    return Boolean(existing[0]);
  },

  async getAttendanceSuggestionForPlacement(input: {
    target: PlacementEvaluationTarget;
    evaluationType: EvaluationType;
    periodMonth?: string | null;
  }): Promise<AttendanceSuggestionSummary> {
    const today = jakartaToday();
    const { rangeStart, rangeEnd } = computeEvaluationDateRange({
      evaluationType: input.evaluationType,
      startDate: input.target.start_date,
      endDate: input.target.end_date,
      today,
      periodMonth: input.periodMonth,
    });

    if (rangeEnd < rangeStart) {
      return {
        total_sessions: 0,
        present_days: 0,
        on_time_days: 0,
        late_days: 0,
        leave_days: 0,
        absent_days: 0,
        attendance_rate: null,
        on_time_rate: null,
        suggested_kehadiran: 3,
        suggested_disiplin: 3,
        range_start: rangeStart,
        range_end: rangeEnd,
      };
    }

    const participantUserIdNum = Number(input.target.participant_user_id);
    const [sessionRows, leaveRows] = await Promise.all([
      db
        .select({
          workDate: workSessions.workDate,
          recordStatus: attendanceRecords.status,
          isLate: attendanceRecords.isLate,
          checkInAt: sql<string | null>`COALESCE(max(${attendance.occurredAtServer}) filter (where ${attendance.type} = 'check_in'), ${attendanceRecords.effectiveCheckInAt})`,
          checkOutAt: sql<string | null>`COALESCE(max(${attendance.occurredAtServer}) filter (where ${attendance.type} = 'check_out'), ${attendanceRecords.effectiveCheckOutAt})`,
        })
        .from(workSessions)
        .leftJoin(attendanceRecords, eq(attendanceRecords.workSessionId, workSessions.id))
        .leftJoin(attendance, eq(attendance.attendanceRecordId, attendanceRecords.id))
        .where(and(
          eq(workSessions.participantUserId, participantUserIdNum),
          gte(workSessions.workDate, rangeStart),
          lte(workSessions.workDate, rangeEnd),
        ))
        .groupBy(
          workSessions.workDate,
          attendanceRecords.status,
          attendanceRecords.isLate,
          attendanceRecords.effectiveCheckInAt,
          attendanceRecords.effectiveCheckOutAt,
        ),
      db
        .select({
          startDate: absenceRequests.startDate,
          endDate: absenceRequests.endDate,
        })
        .from(absenceRequests)
        .where(and(
          eq(absenceRequests.participantUserId, participantUserIdNum),
          eq(absenceRequests.status, 'approved'),
          lte(absenceRequests.startDate, rangeEnd),
          gte(absenceRequests.endDate, rangeStart),
        )),
    ]);

    const sessionByDate = new Map<string, (typeof sessionRows)[number]>();
    for (const row of sessionRows) {
      const existing = sessionByDate.get(row.workDate);
      if (!existing || (!existing.checkInAt && row.checkInAt)) {
        sessionByDate.set(row.workDate, row);
      }
    }

    const candidateDates = new Set<string>(sessionByDate.keys());
    const startCursor = new Date(`${rangeStart}T00:00:00Z`);
    const endCursor = new Date(`${rangeEnd}T00:00:00Z`);
    for (const leave of leaveRows) {
      const clampedStart = leave.startDate > rangeStart ? leave.startDate : rangeStart;
      const clampedEnd = leave.endDate < rangeEnd ? leave.endDate : rangeEnd;
      let cursor = new Date(`${clampedStart}T00:00:00Z`);
      const limit = new Date(`${clampedEnd}T00:00:00Z`);
      while (cursor <= limit && cursor >= startCursor && cursor <= endCursor) {
        candidateDates.add(cursor.toISOString().slice(0, 10));
        cursor = new Date(cursor.getTime() + 86_400_000);
      }
    }

    let totalSessions = 0;
    let presentDays = 0;
    let onTimeDays = 0;
    let lateDays = 0;
    let leaveDays = 0;
    let absentDays = 0;

    for (const date of candidateDates) {
      const session = sessionByDate.get(date);
      const hasApprovedLeave = leaveRows.some((item) => item.startDate <= date && item.endDate >= date);
      const status = resolveCalendarDayStatus({
        hasCheckIn: Boolean(session?.checkInAt),
        hasCheckOut: Boolean(session?.checkOutAt),
        hasApprovedLeave,
        hasSession: Boolean(session),
        recordStatus: session?.recordStatus ?? null,
        isAccountInactive: false,
        isDeactivationBoundaryDay: false,
        isBeforeStartDate: date < input.target.start_date,
        isToday: date >= today,
      });

      if (status === 'Hadir') {
        totalSessions += 1;
        presentDays += 1;
        if (session?.isLate) lateDays += 1;
        else onTimeDays += 1;
      } else if (status === 'Izin') {
        totalSessions += 1;
        leaveDays += 1;
      } else if (status === 'Tidak Hadir') {
        totalSessions += 1;
        absentDays += 1;
      } else if (status === 'Belum Presensi Pulang') {
        totalSessions += 1;
      }
    }

    const suggestion = suggestAttendanceAndDisciplineScores({
      totalSessions,
      presentDays,
      onTimeDays,
    });

    return {
      total_sessions: totalSessions,
      present_days: presentDays,
      on_time_days: onTimeDays,
      late_days: lateDays,
      leave_days: leaveDays,
      absent_days: absentDays,
      attendance_rate: suggestion.attendanceRate,
      on_time_rate: suggestion.onTimeRate,
      suggested_kehadiran: suggestion.suggestedKehadiran,
      suggested_disiplin: suggestion.suggestedDisiplin,
      range_start: rangeStart,
      range_end: rangeEnd,
    };
  },
};
