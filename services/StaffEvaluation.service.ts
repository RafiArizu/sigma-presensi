import crypto from 'node:crypto';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import {
  auditEventsInSigmaPresensi as auditEvents,
  participantEvaluationsInSigmaPresensi as participantEvaluations,
} from '../db/schema/schema.js';
import {
  computeAverageScore,
  StaffEvaluationModel,
  type AttendanceSuggestionSummary,
  type EvaluationScores,
  type EvaluationSortOrder,
  type EvaluationType,
  type ParticipantEvaluationItem,
} from '../models/StaffEvaluationModel.js';

export type SaveEvaluationInput = EvaluationScores & {
  placementId: string;
  evaluationType: EvaluationType;
  periodMonth?: string | null;
  posisiSesuai?: string | null;
  catatan?: string | null;
};

export type UpdateEvaluationInput = EvaluationScores & {
  evaluationType?: EvaluationType;
  periodMonth?: string | null;
  posisiSesuai?: string | null;
  catatan?: string | null;
};

function createDomainError(code: string, message: string) {
  return Object.assign(new Error(code), { code, message });
}

function normalizeOptionalString(value?: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function normalizePeriodMonth(evaluationType: EvaluationType, periodMonth?: string | null): string | null {
  if (evaluationType === 'final') return null;
  const trimmed = periodMonth?.trim() ?? '';
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(trimmed)) {
    throw createDomainError('INVALID_EVALUATION_PERIOD', 'Bulan evaluasi berkala wajib berformat YYYY-MM.');
  }
  return trimmed;
}

function extractScores(input: EvaluationScores): EvaluationScores {
  return {
    kehadiran: input.kehadiran,
    disiplin: input.disiplin,
    skill_teknis: input.skill_teknis,
    komunikasi: input.komunikasi,
    inisiatif: input.inisiatif,
    kerjasama: input.kerjasama,
    problem_solving: input.problem_solving,
    sikap_kerja: input.sikap_kerja,
    hasil_kerja: input.hasil_kerja,
  };
}

function isUniqueConstraintError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && (error as { code?: string }).code === '23505';
}

export async function listStaffEvaluations(filters: {
  type?: 'all' | EvaluationType;
  month?: string;
  divisi?: string;
  institution?: string;
  search?: string;
  sort?: EvaluationSortOrder;
}): Promise<ParticipantEvaluationItem[]> {
  return StaffEvaluationModel.list(filters);
}

export async function suggestStaffEvaluationScores(input: {
  placementId: string;
  evaluationType: EvaluationType;
  periodMonth?: string | null;
}): Promise<AttendanceSuggestionSummary> {
  const target = await StaffEvaluationModel.findPlacementTarget(input.placementId);
  if (!target) {
    throw createDomainError('PLACEMENT_NOT_FOUND', 'Penempatan peserta tidak ditemukan.');
  }

  const normalizedMonth = normalizePeriodMonth(input.evaluationType, input.periodMonth);
  return StaffEvaluationModel.getAttendanceSuggestionForPlacement({
    target,
    evaluationType: input.evaluationType,
    periodMonth: normalizedMonth,
  });
}

export async function createStaffEvaluation(
  staffUserId: string,
  input: SaveEvaluationInput,
): Promise<ParticipantEvaluationItem> {
  const target = await StaffEvaluationModel.findPlacementTarget(input.placementId);
  if (!target) {
    throw createDomainError('PLACEMENT_NOT_FOUND', 'Penempatan peserta tidak ditemukan.');
  }

  const normalizedMonth = normalizePeriodMonth(input.evaluationType, input.periodMonth);
  const duplicate = await StaffEvaluationModel.hasDuplicateActiveEvaluation({
    placementId: target.placement_id,
    evaluationType: input.evaluationType,
    periodMonth: normalizedMonth,
  });
  if (duplicate) {
    throw createDomainError(
      'DUPLICATE_EVALUATION_PERIOD',
      input.evaluationType === 'final'
        ? 'Penilaian akhir untuk penempatan peserta ini sudah ada.'
        : `Penilaian berkala bulan ${normalizedMonth} untuk peserta ini sudah ada.`,
    );
  }

  const scores = extractScores(input);
  const averageScore = computeAverageScore(scores);
  const posisiSesuai = normalizeOptionalString(input.posisiSesuai);
  const catatan = normalizeOptionalString(input.catatan);

  try {
    const createdId = await db.transaction(async (tx) => {
      const inserted = await tx
        .insert(participantEvaluations)
        .values({
          placementId: BigInt(target.placement_id),
          participantUserId: Number(target.participant_user_id),
          evaluatorUserId: Number(staffUserId),
          evaluationType: input.evaluationType,
          periodMonth: normalizedMonth,
          kehadiran: scores.kehadiran,
          disiplin: scores.disiplin,
          skillTeknis: scores.skill_teknis,
          komunikasi: scores.komunikasi,
          inisiatif: scores.inisiatif,
          kerjasama: scores.kerjasama,
          problemSolving: scores.problem_solving,
          sikapKerja: scores.sikap_kerja,
          hasilKerja: scores.hasil_kerja,
          averageScore,
          posisiSesuai,
          catatan,
        })
        .returning({ id: participantEvaluations.id });

      const evaluationId = inserted[0]?.id;
      if (!evaluationId) {
        throw new Error('EVALUATION_INSERT_FAILED');
      }

      await tx.insert(auditEvents).values({
        actorUserId: /^\d+$/.test(staffUserId) ? Number(staffUserId) : null,
        authorityScope: 'staff_evaluations',
        action: 'staff_evaluation_created',
        entityType: 'participant_evaluation',
        entityId: String(evaluationId),
        requestId: crypto.randomUUID(),
        safeChanges: {
          placementId: target.placement_id,
          participantUserId: target.participant_user_id,
          evaluationType: input.evaluationType,
          periodMonth: normalizedMonth,
          averageScore: Number(averageScore),
        },
      });

      return String(evaluationId);
    });

    const created = await StaffEvaluationModel.findById(createdId);
    if (!created) throw new Error('EVALUATION_LOAD_AFTER_CREATE_FAILED');
    return created;
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw createDomainError(
        'DUPLICATE_EVALUATION_PERIOD',
        input.evaluationType === 'final'
          ? 'Penilaian akhir untuk penempatan peserta ini sudah ada.'
          : `Penilaian berkala bulan ${normalizedMonth} untuk peserta ini sudah ada.`,
      );
    }
    throw error;
  }
}

export async function updateStaffEvaluation(
  staffUserId: string,
  evaluationId: string,
  input: UpdateEvaluationInput,
): Promise<ParticipantEvaluationItem | null> {
  const existing = await StaffEvaluationModel.findById(evaluationId);
  if (!existing) return null;

  const nextType = input.evaluationType ?? existing.evaluation_type;
  const nextPeriodMonth = normalizePeriodMonth(
    nextType,
    input.periodMonth !== undefined ? input.periodMonth : existing.period_month,
  );

  const duplicate = await StaffEvaluationModel.hasDuplicateActiveEvaluation({
    placementId: existing.placement_id,
    evaluationType: nextType,
    periodMonth: nextPeriodMonth,
    excludeId: existing.id,
  });
  if (duplicate) {
    throw createDomainError(
      'DUPLICATE_EVALUATION_PERIOD',
      nextType === 'final'
        ? 'Penilaian akhir untuk penempatan peserta ini sudah ada.'
        : `Penilaian berkala bulan ${nextPeriodMonth} untuk peserta ini sudah ada.`,
    );
  }

  const scores = extractScores(input);
  const averageScore = computeAverageScore(scores);
  const posisiSesuai = normalizeOptionalString(input.posisiSesuai);
  const catatan = normalizeOptionalString(input.catatan);

  try {
    await db.transaction(async (tx) => {
      await tx
        .update(participantEvaluations)
        .set({
          evaluatorUserId: Number(staffUserId),
          evaluationType: nextType,
          periodMonth: nextPeriodMonth,
          kehadiran: scores.kehadiran,
          disiplin: scores.disiplin,
          skillTeknis: scores.skill_teknis,
          komunikasi: scores.komunikasi,
          inisiatif: scores.inisiatif,
          kerjasama: scores.kerjasama,
          problemSolving: scores.problem_solving,
          sikapKerja: scores.sikap_kerja,
          hasilKerja: scores.hasil_kerja,
          averageScore,
          posisiSesuai,
          catatan,
          updatedAt: sql`CURRENT_TIMESTAMP(6)`,
        })
        .where(and(
          eq(participantEvaluations.id, Number(existing.id)),
          isNull(participantEvaluations.deletedAt),
        ));

      await tx.insert(auditEvents).values({
        actorUserId: /^\d+$/.test(staffUserId) ? Number(staffUserId) : null,
        authorityScope: 'staff_evaluations',
        action: 'staff_evaluation_updated',
        entityType: 'participant_evaluation',
        entityId: existing.id,
        requestId: crypto.randomUUID(),
        safeChanges: {
          placementId: existing.placement_id,
          evaluationType: nextType,
          periodMonth: nextPeriodMonth,
          previousAverageScore: existing.average_score,
          newAverageScore: Number(averageScore),
        },
      });
    });

    return StaffEvaluationModel.findById(existing.id);
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw createDomainError(
        'DUPLICATE_EVALUATION_PERIOD',
        nextType === 'final'
          ? 'Penilaian akhir untuk penempatan peserta ini sudah ada.'
          : `Penilaian berkala bulan ${nextPeriodMonth} untuk peserta ini sudah ada.`,
      );
    }
    throw error;
  }
}

export async function deleteStaffEvaluation(
  staffUserId: string,
  evaluationId: string,
): Promise<boolean> {
  const existing = await StaffEvaluationModel.findById(evaluationId);
  if (!existing) return false;

  await db.transaction(async (tx) => {
    await tx
      .update(participantEvaluations)
      .set({
        deletedAt: sql`CURRENT_TIMESTAMP(6)`,
        updatedAt: sql`CURRENT_TIMESTAMP(6)`,
      })
      .where(and(
        eq(participantEvaluations.id, Number(existing.id)),
        isNull(participantEvaluations.deletedAt),
      ));

    await tx.insert(auditEvents).values({
      actorUserId: /^\d+$/.test(staffUserId) ? Number(staffUserId) : null,
      authorityScope: 'staff_evaluations',
      action: 'staff_evaluation_deleted',
      entityType: 'participant_evaluation',
      entityId: existing.id,
      requestId: crypto.randomUUID(),
      safeChanges: {
        placementId: existing.placement_id,
        participantUserId: existing.participant_user_id,
        evaluationType: existing.evaluation_type,
        periodMonth: existing.period_month,
      },
    });
  });

  return true;
}
