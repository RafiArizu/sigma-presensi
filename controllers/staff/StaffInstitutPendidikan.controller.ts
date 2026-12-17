import type { RequestHandler } from 'express';
import { z } from 'zod';
import { InstitutPendidikanModel, normalizeInstitutionName } from '../../models/InstitutPendidikanModel.js';

const idSchema = z.string().regex(/^\d+$/, 'ID institut tidak valid');
const inputSchema = z.object({
  name: z.string().transform(normalizeInstitutionName).pipe(z.string().min(2).max(200)),
  type: z.enum(['Sekolah', 'Perguruan Tinggi']),
  status: z.enum(['Aktif', 'Non Aktif']),
});

const InstitutPendidikan = (institution: Awaited<ReturnType<typeof InstitutPendidikanModel.findForStaff>>[number]) => ({
  id: institution.id,
  name: institution.name,
  type: institution.type,
  status: institution.status,
  owner: institution.owner,
  createdAt: institution.createdAt,
  deletedAt: institution.deletedAt,
});

function isDuplicateError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && (error as { code?: string }).code === '23505';
}

const list: RequestHandler = async (request, response, next) => {
  try {
    const records = await InstitutPendidikanModel.findForStaff(request.session.userId!);
    response.json({ institutions: records.map(InstitutPendidikan) });
  } catch (error) {
    next(error);
  }
};

const create: RequestHandler = async (request, response, next) => {
  try {
    const input = inputSchema.safeParse(request.body);
    if (!input.success) {
      response.status(400).json({ code: 'INVALID_INSTITUTION_INPUT', message: 'Data institut tidak valid', details: input.error.flatten().fieldErrors });
      return;
    }
    const institution = await InstitutPendidikanModel.create({ ...input.data, ownerId: request.session.userId! });
    response.status(201).json({ institution: InstitutPendidikan(institution) });
  } catch (error) {
    if (isDuplicateError(error)) {
      response.status(409).json({ code: 'INSTITUTION_ALREADY_EXISTS', message: 'Institut aktif dengan nama dan jenis yang sama sudah ada' });
      return;
    }
    next(error);
  }
};

const update: RequestHandler = async (request, response, next) => {
  try {
    const id = idSchema.safeParse(request.params.id);
    if (!id.success) {
      response.status(400).json({ code: 'INVALID_INSTITUTION_ID', message: 'ID institut tidak valid' });
      return;
    }
    const input = inputSchema.safeParse(request.body);
    if (!input.success) {
      response.status(400).json({ code: 'INVALID_INSTITUTION_INPUT', message: 'Data institut tidak valid', details: input.error.flatten().fieldErrors });
      return;
    }
    const institution = await InstitutPendidikanModel.update(id.data, request.session.userId!, input.data);
    if (!institution) {
      response.status(404).json({ code: 'INSTITUTION_NOT_FOUND', message: 'Institut tidak ditemukan' });
      return;
    }
    response.json({ institution: InstitutPendidikan(institution) });
  } catch (error) {
    if (isDuplicateError(error)) {
      response.status(409).json({ code: 'INSTITUTION_ALREADY_EXISTS', message: 'Institut aktif dengan nama dan jenis yang sama sudah ada' });
      return;
    }
    next(error);
  }
};

const remove: RequestHandler = async (request, response, next) => {
  try {
    const id = idSchema.safeParse(request.params.id);
    if (!id.success) {
      response.status(400).json({ code: 'INVALID_INSTITUTION_ID', message: 'ID institut tidak valid' });
      return;
    }
    if (!(await InstitutPendidikanModel.remove(id.data, request.session.userId!))) {
      response.status(404).json({ code: 'INSTITUTION_NOT_FOUND', message: 'Institut tidak ditemukan' });
      return;
    }
    response.status(204).send();
  } catch (error) {
    next(error);
  }
};

export const staffInstitutPendidikanController = { list, create, update, remove };
