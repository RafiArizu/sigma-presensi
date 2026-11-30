import type { RequestHandler } from 'express';
import { z } from 'zod';
import { ALLOWED_SHIFT_DAYS, DEFAULT_SHIFT_DAYS, StaffScheduleModel } from '../../models/StaffScheduleModel.js';
import { runDailyAttendanceCycle } from '../../services/DailyWorkSession.service.js';

const idSchema = z.string().regex(/^\d+$/, 'ID tidak valid');
const shiftSchema = z.object({
  name: z.string().trim().min(1, 'Nama shift wajib diisi').max(250, 'Nama shift maksimal 250 karakter'),
  days: z.array(z.enum(ALLOWED_SHIFT_DAYS)).min(1, 'Pilih minimal 1 hari berlaku (Senin–Sabtu)').default([...DEFAULT_SHIFT_DAYS]),
  startTime: z.string().regex(/^\d{2}:\d{2}$/, 'Jam masuk tidak valid'),
  endTime: z.string().regex(/^\d{2}:\d{2}$/, 'Jam pulang tidak valid'),
  lateToleranceMinutes: z.coerce
    .number()
    .int('Toleransi telat harus bilangan bulat')
    .min(0, 'Toleransi telat minimal 0 menit')
    .max(180, 'Toleransi telat maksimal 180 menit')
    .default(5),
  allowCheckoutOutsideRadius: z.boolean().default(true),
  locationId: z.coerce.number().int().positive(),
  status: z.enum(['Aktif', 'Non Aktif']),
}).superRefine((value, context) => {
  if (value.endTime <= value.startTime) {
    context.addIssue({ code: 'custom', path: ['endTime'], message: 'Jam pulang harus setelah jam masuk' });
  }
});

function firstValidationError(error: z.ZodError): string {
  const fieldErrors = error.flatten().fieldErrors as Record<string, string[] | undefined>;
  for (const key of ['name', 'days', 'startTime', 'endTime', 'lateToleranceMinutes', 'allowCheckoutOutsideRadius', 'locationId', 'status']) {
    if (fieldErrors[key]?.[0]) return fieldErrors[key]![0];
  }
  return 'Data shift tidak valid';
}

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
    response.status(400).json({ code: 'INVALID_SHIFT_INPUT', message: firstValidationError(input.error), details: input.error.flatten().fieldErrors });
    return;
  }
  try {
    const shiftId = await StaffScheduleModel.create({ ...input.data, staffUserId: String(request.session.userId) });
    if (!shiftId) { response.status(400).json({ code: 'INVALID_SHIFT_LOCATION', message: 'Lokasi aktif tidak tersedia' }); return; }
    await runDailyAttendanceCycle();
    response.status(201).json({ shift_id: shiftId });
  } catch (error) {
    next(error);
  }
};

export const staffScheduleUpdateController: RequestHandler = async (request, response, next) => {
  const id = idSchema.safeParse(request.params.id);
  const input = shiftSchema.safeParse(request.body);
  if (!id.success) { response.status(400).json({ code: 'INVALID_SHIFT_ID', message: 'ID shift tidak valid' }); return; }
  if (!input.success) { response.status(400).json({ code: 'INVALID_SHIFT_INPUT', message: firstValidationError(input.error), details: input.error.flatten().fieldErrors }); return; }
  try {
    const updated = await StaffScheduleModel.update(id.data, { ...input.data, staffUserId: String(request.session.userId) });
    if (updated === null) { response.status(400).json({ code: 'INVALID_SHIFT_LOCATION', message: 'Lokasi aktif tidak tersedia' }); return; }
    if (!updated) { response.status(404).json({ code: 'SHIFT_NOT_FOUND', message: 'Shift tidak ditemukan' }); return; }
    await runDailyAttendanceCycle();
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
