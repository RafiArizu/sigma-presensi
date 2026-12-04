import type { RequestHandler } from 'express';
import { z } from 'zod';
import { InstitutPendidikanModel, normalizeInstitutionName } from '../../models/InstitutPendidikanModel.js';
import { SuperAdminActivityModel } from '../../models/SuperAdminActivityModel.js';

const idSchema = z.string().regex(/^\d+$/, 'ID institut tidak valid');
const inputSchema = z.object({
  name: z.string().transform(normalizeInstitutionName).pipe(z.string().min(2).max(200)),
  type: z.enum(['Sekolah', 'Perguruan Tinggi']),
  status: z.enum(['Aktif', 'Non Aktif']),
});

const publicInstitution = (institution: Awaited<ReturnType<typeof InstitutPendidikanModel.findAllIncludingDeleted>>[number]) => ({
  id: institution.id,
  name: institution.name,
  type: institution.type,
  status: institution.status,
  owner: institution.owner,
  createdAt: institution.createdAt,
  deletedAt: institution.deletedAt,
});

const list: RequestHandler = async (request, response, next) => {
  try {
    const records = await InstitutPendidikanModel.findForStaff(request.session.userId!);
    response.json({ institutions: records.map(publicInstitution) });
  } catch (error) {
    next(error);
  }
};

const listForAdmin: RequestHandler = async (_request, response, next) => {
  try {
    const records = await InstitutPendidikanModel.findAllIncludingDeleted();
    response.json({ institutions: records.map(publicInstitution) });
  } catch (error) {
    next(error);
  }
};

const detail: RequestHandler = async (request, response, next) => {
  try {
    const id = idSchema.safeParse(request.params.id);
    if (!id.success) {
      response.status(400).json({ code: 'INVALID_INSTITUTION_ID', message: 'ID institut tidak valid' });
      return;
    }
    const institution = await InstitutPendidikanModel.findByIdIncludingDeleted(id.data);
    if (!institution || institution.deletedAt) {
      response.status(404).json({ code: 'INSTITUTION_NOT_FOUND', message: 'Institut tidak ditemukan' });
      return;
    }
    response.json({ institution: publicInstitution(institution) });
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
    if (request.session?.role === 'super_admin') {
      await SuperAdminActivityModel.record({
        actorUserId: request.session.userId,
        action: 'institution_created',
        entityType: 'institution',
        entityId: institution.id,
        label: `Menambah institut ${institution.name}`,
        category: 'building',
      });
    }
    response.status(201).json({ institution: publicInstitution(institution) });
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && (error as { code?: string }).code === '23505') {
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
    if (request.session?.role === 'super_admin') {
      await SuperAdminActivityModel.record({
        actorUserId: request.session.userId,
        action: 'institution_updated',
        entityType: 'institution',
        entityId: institution.id,
        label: `Memperbarui institut ${institution.name}`,
        category: 'building',
      });
    }
    response.json({ institution: publicInstitution(institution) });
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && (error as { code?: string }).code === '23505') {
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
    const existing = await InstitutPendidikanModel.findByIdIncludingDeleted(id.data);
    if (!(await InstitutPendidikanModel.remove(id.data, request.session.userId!))) {
      response.status(404).json({ code: 'INSTITUTION_NOT_FOUND', message: 'Institut tidak ditemukan' });
      return;
    }
    if (request.session?.role === 'super_admin') {
      await SuperAdminActivityModel.record({
        actorUserId: request.session.userId,
        action: 'institution_deleted',
        entityType: 'institution',
        entityId: id.data,
        label: `Menonaktifkan institut ${existing?.name ?? id.data}`,
        category: 'building',
      });
    }
    response.status(204).send();
  } catch (error) {
    next(error);
  }
};

const restore: RequestHandler = async (request, response, next) => {
  try {
    const id = idSchema.safeParse(request.params.id);
    if (!id.success) {
      response.status(400).json({ code: 'INVALID_INSTITUTION_ID', message: 'ID institut tidak valid' });
      return;
    }
    const existing = await InstitutPendidikanModel.findByIdIncludingDeleted(id.data);
    if (!existing) {
      response.status(404).json({ code: 'INSTITUTION_NOT_FOUND', message: 'Institut tidak ditemukan' });
      return;
    }
    if (!existing.deletedAt) {
      response.status(400).json({ code: 'INSTITUTION_NOT_DELETED', message: 'Institut tidak dalam status terhapus' });
      return;
    }
    const restored = await InstitutPendidikanModel.restore(id.data);
    if (!restored) {
      response.status(404).json({ code: 'INSTITUTION_NOT_FOUND', message: 'Institut tidak ditemukan' });
      return;
    }
    if (request.session?.role === 'super_admin') {
      await SuperAdminActivityModel.record({
        actorUserId: request.session.userId,
        action: 'institution_restored',
        entityType: 'institution',
        entityId: restored.id,
        label: `Memulihkan institut ${restored.name}`,
        category: 'building',
      });
    }
    response.json({ institution: publicInstitution(restored) });
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && (error as { code?: string }).code === '23505') {
      response.status(409).json({ code: 'INSTITUTION_ALREADY_EXISTS', message: 'Institut aktif dengan nama dan jenis yang sama sudah ada' });
      return;
    }
    next(error);
  }
};

const permanentRemove: RequestHandler = async (request, response, next) => {
  try {
    const id = idSchema.safeParse(request.params.id);
    if (!id.success) {
      response.status(400).json({ code: 'INVALID_INSTITUTION_ID', message: 'ID institut tidak valid' });
      return;
    }
    const existing = await InstitutPendidikanModel.findByIdIncludingDeleted(id.data);
    if (!(await InstitutPendidikanModel.permanentDelete(id.data))) {
      response.status(404).json({ code: 'INSTITUTION_NOT_FOUND', message: 'Institut tidak ditemukan' });
      return;
    }
    if (request.session?.role === 'super_admin') {
      await SuperAdminActivityModel.record({
        actorUserId: request.session.userId,
        action: 'institution_permanent_deleted',
        entityType: 'institution',
        entityId: id.data,
        label: `Menghapus permanen institut ${existing?.name ?? id.data}`,
        category: 'building',
      });
    }
    response.status(204).send();
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && (error as { code?: string }).code === '23503') {
      response.status(409).json({ code: 'INSTITUTION_HAS_RELATIONS', message: 'Institut masih terhubung dengan data peserta sehingga tidak dapat dihapus permanen' });
      return;
    }
    next(error);
  }
};

export const staffInstitutPendidikanController = { list, create, update, remove };
export const adminInstitutPendidikanController = { list: listForAdmin, detail, create, update, remove, restore, permanentRemove };