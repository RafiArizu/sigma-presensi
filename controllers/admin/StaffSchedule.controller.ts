import type { RequestHandler } from 'express';
import { z } from 'zod';
import { StaffScheduleModel } from '../../models/StaffScheduleModel.js';

const idSchema = z.string().regex(/^\d+$/, 'ID tidak valid');
const shiftSchema = z.object({
  name: z.string().trim().min(1, 'Nama shift wajib diisi').max(250, 'Nama shift maksimal 250 karakter'),
  startTime: z.string().regex(/^\d{2}:\d{2}$/, 'Jam masuk tidak valid'),
  endTime: z.string().regex(/^\d{2}:\d{2}$/, 'Jam pulang tidak valid'),
  locationId: z.coerce.number().int().positive(),
  status: z.enum(['Aktif', 'Non Aktif']),
}).superRefine((value, context) => {
  if (value.endTime <= value.startTime) context.addIssue({ code: 'custom', path: ['endTime'], message: 'Jam pulang harus setelah jam masuk' });
});

export const staffSchedulesController: RequestHandler = async (request, response, next) => {
  try {
    const data = await StaffScheduleModel.findAll(String(request.session.userId));
    response.json(data);
  } catch (error) {
    next(error);
  }
};

export const staffScheduleCreateController: RequestHandler = async (request, response, next) => {
  const input = shiftSchema.safeParse(request.body);
  if (!input.success) {
    response.status(400).json({ code: 'INVALID_SHIFT_INPUT', message: 'Data shift tidak valid', details: input.error.flatten().fieldErrors });
    return;
  }
  try {
    const shiftId = await StaffScheduleModel.create({ ...input.data, staffUserId: String(request.session.userId) });
    if (!shiftId) { response.status(400).json({ code: 'INVALID_SHIFT_LOCATION', message: 'Lokasi aktif tidak tersedia' }); return; }
    response.status(201).json({ shift_id: shiftId });
  } catch (error) {
    next(error);
  }
};

export const staffScheduleUpdateController: RequestHandler = async (request, response, next) => {
  const id = idSchema.safeParse(request.params.id);
  const input = shiftSchema.safeParse(request.body);
  if (!id.success) { response.status(400).json({ code: 'INVALID_SHIFT_ID', message: 'ID shift tidak valid' }); return; }
  if (!input.success) { response.status(400).json({ code: 'INVALID_SHIFT_INPUT', message: 'Data shift tidak valid', details: input.error.flatten().fieldErrors }); return; }
  try {
    const updated = await StaffScheduleModel.update(id.data, { ...input.data, staffUserId: String(request.session.userId) });
    if (updated === null) { response.status(400).json({ code: 'INVALID_SHIFT_LOCATION', message: 'Lokasi aktif tidak tersedia' }); return; }
    if (!updated) { response.status(404).json({ code: 'SHIFT_NOT_FOUND', message: 'Shift tidak ditemukan' }); return; }
    response.json({ shift_id: id.data });
  } catch (error) {
    next(error);
  }
};

export const staffScheduleDeleteController: RequestHandler = async (request, response, next) => {
  const id = idSchema.safeParse(request.params.id);
  if (!id.success) { response.status(400).json({ code: 'INVALID_SHIFT_ID', message: 'ID shift tidak valid' }); return; }
  try {
    if (!(await StaffScheduleModel.remove(id.data, String(request.session.userId)))) { response.status(404).json({ code: 'SHIFT_NOT_FOUND', message: 'Shift tidak ditemukan' }); return; }
    response.status(204).send();
  } catch (error) {
    next(error);
  }
};
