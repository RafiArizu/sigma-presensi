import type { RequestHandler } from 'express';
import { z } from 'zod';
import { PESERTA_DIVISI_VALUES } from '../../db/schema/schema.js';
import {
  createStaffEvaluation,
  deleteStaffEvaluation,
  listStaffEvaluations,
  suggestStaffEvaluationScores,
  updateStaffEvaluation,
} from '../../services/StaffEvaluation.service.js';

const idSchema = z.string().regex(/^\d+$/, 'ID tidak valid');
const scoreField = z.coerce
  .number()
  .int('Skor kriteria harus bilangan bulat')
  .min(1, 'Skor minimal 1')
  .max(5, 'Skor maksimal 5');

const listQuerySchema = z.object({
  divisi: z.string().trim().max(150).optional(),
  institution: z.string().trim().max(200).optional(),
  search: z.string().trim().max(150).optional(),
  sort: z.enum(['average_desc', 'name_asc', 'updated_desc']).optional(),
});

const suggestQuerySchema = z.object({
  placementId: idSchema,
  type: z.enum(['final']).optional().default('final'),
});

const createEvaluationSchema = z.object({
  placementId: z.coerce.string().regex(/^\d+$/, 'ID penempatan tidak valid'),
  evaluationType: z.enum(['final']).optional().default('final'),
  kehadiran: scoreField,
  disiplin: scoreField,
  skill_teknis: scoreField,
  komunikasi: scoreField,
  inisiatif: scoreField,
  kerjasama: scoreField,
  problem_solving: scoreField,
  sikap_kerja: scoreField,
  hasil_kerja: scoreField,
  posisiSesuai: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? null : typeof value === 'string' ? value.trim() : value),
    z.enum(PESERTA_DIVISI_VALUES, { message: 'Pilihan posisi yang sesuai tidak valid' }).nullish(),
  ),
  catatan: z.string().trim().max(1000, 'Catatan maksimal 1000 karakter').nullish(),
});

const updateEvaluationSchema = createEvaluationSchema.omit({ placementId: true });

function firstValidationError(error: z.ZodError): string {
  const flattened = error.flatten().fieldErrors as Record<string, string[] | undefined>;
  for (const key of [
    'placementId',
    'evaluationType',
    'periodMonth',
    'kehadiran',
    'disiplin',
    'skill_teknis',
    'komunikasi',
    'inisiatif',
    'kerjasama',
    'problem_solving',
    'sikap_kerja',
    'hasil_kerja',
    'posisiSesuai',
    'catatan',
    'type',
    'month',
  ]) {
    if (flattened[key]?.[0]) return flattened[key]![0];
  }
  return 'Data penilaian tidak valid';
}

const DOMAIN_ERROR_STATUS: Record<string, number> = {
  INVALID_EVALUATION_PERIOD: 400,
  PLACEMENT_NOT_FOUND: 404,
  DUPLICATE_EVALUATION_PERIOD: 409,
};

function handleEvaluationDomainError(
  error: unknown,
  response: Parameters<RequestHandler>[1],
  next: Parameters<RequestHandler>[2],
) {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const domainError = error as { code?: string; message?: string };
    if (domainError.code && domainError.code in DOMAIN_ERROR_STATUS) {
      response.status(DOMAIN_ERROR_STATUS[domainError.code]!).json({
        code: domainError.code,
        message: domainError.message ?? 'Permintaan penilaian tidak valid',
      });
      return;
    }
  }
  next(error);
}

export const staffEvaluationsListController: RequestHandler = async (request, response, next) => {
  const parsed = listQuerySchema.safeParse(request.query);
  if (!parsed.success) {
    response.status(400).json({
      code: 'INVALID_EVALUATION_FILTER',
      message: firstValidationError(parsed.error),
    });
    return;
  }

  try {
    const evaluations = await listStaffEvaluations(parsed.data);
    response.json({ evaluations, divisions: [...PESERTA_DIVISI_VALUES] });
  } catch (error) {
    next(error);
  }
};

export const staffEvaluationSuggestController: RequestHandler = async (request, response, next) => {
  const parsed = suggestQuerySchema.safeParse(request.query);
  if (!parsed.success) {
    response.status(400).json({
      code: 'INVALID_SUGGEST_QUERY',
      message: firstValidationError(parsed.error),
    });
    return;
  }

  try {
    const suggestion = await suggestStaffEvaluationScores({
      placementId: parsed.data.placementId,
      evaluationType: 'final',
      periodMonth: null,
    });
    response.json({ suggestion });
  } catch (error) {
    handleEvaluationDomainError(error, response, next);
  }
};

export const staffEvaluationCreateController: RequestHandler = async (request, response, next) => {
  const parsed = createEvaluationSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({
      code: 'INVALID_EVALUATION_INPUT',
      message: firstValidationError(parsed.error),
      details: parsed.error.flatten().fieldErrors,
    });
    return;
  }

  try {
    const evaluation = await createStaffEvaluation(String(request.session.userId), {
      ...parsed.data,
      evaluationType: 'final',
      periodMonth: null,
    });
    response.status(201).json({ evaluation });
  } catch (error) {
    handleEvaluationDomainError(error, response, next);
  }
};

export const staffEvaluationUpdateController: RequestHandler = async (request, response, next) => {
  const idParsed = idSchema.safeParse(request.params.id);
  if (!idParsed.success) {
    response.status(400).json({ code: 'INVALID_EVALUATION_ID', message: 'ID penilaian tidak valid' });
    return;
  }

  const parsed = updateEvaluationSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({
      code: 'INVALID_EVALUATION_INPUT',
      message: firstValidationError(parsed.error),
      details: parsed.error.flatten().fieldErrors,
    });
    return;
  }

  try {
    const evaluation = await updateStaffEvaluation(String(request.session.userId), idParsed.data, {
      ...parsed.data,
      evaluationType: 'final',
      periodMonth: null,
    });
    if (!evaluation) {
      response.status(404).json({ code: 'EVALUATION_NOT_FOUND', message: 'Data penilaian tidak ditemukan' });
      return;
    }
    response.json({ evaluation });
  } catch (error) {
    handleEvaluationDomainError(error, response, next);
  }
};

export const staffEvaluationDeleteController: RequestHandler = async (request, response, next) => {
  const idParsed = idSchema.safeParse(request.params.id);
  if (!idParsed.success) {
    response.status(400).json({ code: 'INVALID_EVALUATION_ID', message: 'ID penilaian tidak valid' });
    return;
  }

  try {
    const deleted = await deleteStaffEvaluation(String(request.session.userId), idParsed.data);
    if (!deleted) {
      response.status(404).json({ code: 'EVALUATION_NOT_FOUND', message: 'Data penilaian tidak ditemukan' });
      return;
    }
    response.status(204).send();
  } catch (error) {
    next(error);
  }
};
