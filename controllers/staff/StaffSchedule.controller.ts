import type { RequestHandler } from 'express';
import { z } from 'zod';
import { LocationModel, type LocationStatus } from '../../models/LocationModel.js';
import {
  ALLOWED_SHIFT_DAYS,
  DEFAULT_SHIFT_DAYS,
  resolveLateToleranceParts,
  StaffScheduleModel,
} from '../../models/StaffScheduleModel.js';
import { runDailyAttendanceCycle } from '../../services/DailyWorkSession.service.js';

const idSchema = z.string().regex(/^\d+$/, 'ID tidak valid');
const shiftSchema = z.object({
  name: z.string().trim().min(1, 'Nama shift wajib diisi').max(250, 'Nama shift maksimal 250 karakter'),
  days: z.array(z.enum(ALLOWED_SHIFT_DAYS)).min(1, 'Pilih minimal 1 hari berlaku (Senin–Sabtu)').default([...DEFAULT_SHIFT_DAYS]),
  checkInOpenTime: z.string().regex(/^\d{2}:\d{2}$/, 'Jam presensi dibuka tidak valid').optional(),
  startTime: z.string().regex(/^\d{2}:\d{2}$/, 'Jam masuk tidak valid'),
  endTime: z.string().regex(/^\d{2}:\d{2}$/, 'Jam pulang tidak valid'),
  lateToleranceHours: z.coerce
    .number()
    .int('Jam toleransi telat harus bilangan bulat')
    .min(0, 'Jam toleransi telat minimal 0 jam')
    .max(3, 'Jam toleransi telat maksimal 3 jam')
    .optional(),
  lateToleranceMinute: z.coerce
    .number()
    .int('Menit toleransi telat harus bilangan bulat')
    .min(0, 'Menit toleransi telat minimal 0 menit')
    .max(59, 'Menit toleransi telat maksimal 59 menit')
    .optional(),
  lateToleranceMinutes: z.coerce
    .number()
    .int('Toleransi telat harus bilangan bulat')
    .min(0, 'Toleransi telat minimal 0 menit')
    .max(180, 'Toleransi telat maksimal 180 menit')
    .optional(),
  allowCheckoutOutsideRadius: z.boolean().default(true),
  locationId: z.coerce.number().int().positive(),
  status: z.enum(['Aktif', 'Non Aktif']),
}).superRefine((value, context) => {
  if (value.checkInOpenTime && value.checkInOpenTime > value.startTime) {
    context.addIssue({
      code: 'custom',
      path: ['checkInOpenTime'],
      message: 'Jam presensi dibuka tidak boleh lebih lambat dari jam masuk',
    });
  }
  if (value.endTime <= value.startTime) {
    context.addIssue({ code: 'custom', path: ['endTime'], message: 'Jam pulang harus setelah jam masuk' });
  }
  if (value.lateToleranceHours !== undefined || value.lateToleranceMinute !== undefined) {
    const totalFromParts = (value.lateToleranceHours ?? 0) * 60 + (value.lateToleranceMinute ?? 0);
    if (totalFromParts > 180) {
      context.addIssue({
        code: 'custom',
        path: ['lateToleranceMinute'],
        message: 'Total toleransi telat maksimal 3 jam (180 menit)',
      });
    }
  }
});

function firstValidationError(error: z.ZodError): string {
  const fieldErrors = error.flatten().fieldErrors as Record<string, string[] | undefined>;
  for (const key of ['name', 'days', 'checkInOpenTime', 'startTime', 'endTime', 'lateToleranceHours', 'lateToleranceMinute', 'lateToleranceMinutes', 'allowCheckoutOutsideRadius', 'locationId', 'status']) {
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
    const tolerance = resolveLateToleranceParts(input.data);
    const shiftId = await StaffScheduleModel.create({
      ...input.data,
      ...tolerance,
      staffUserId: String(request.session.userId),
    });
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
    const tolerance = resolveLateToleranceParts(input.data);
    const updated = await StaffScheduleModel.update(id.data, {
      ...input.data,
      ...tolerance,
      staffUserId: String(request.session.userId),
    });
    if (updated === null) { response.status(400).json({ code: 'INVALID_SHIFT_LOCATION', message: 'Lokasi aktif tidak tersedia' }); return; }
    if (!updated) { response.status(404).json({ code: 'SHIFT_NOT_FOUND', message: 'Shift tidak ditemukan' }); return; }
    await runDailyAttendanceCycle();
    response.json({ shift_id: id.data });
  } catch (error) {
    next(error);
  }
};

const locationSchema = z.object({
  status: z.enum(['Non Aktif', 'Aktif']),
  alamat: z.string().trim().min(3, 'Alamat lokasi minimal 3 karakter').max(150, 'Alamat lokasi maksimal 150 karakter'),
  latitude: z.coerce.number().finite().min(-90, 'Latitude tidak valid').max(90, 'Latitude tidak valid'),
  longitude: z.coerce.number().finite().min(-180, 'Longitude tidak valid').max(180, 'Longitude tidak valid'),
  radiusMeters: z.coerce.number().finite().positive('Radius minimal 1 meter').max(10000, 'Radius maksimal 10.000 meter'),
});

function publicLocation(location: {
  id: string;
  alamat: string;
  latitude: string;
  longitude: string;
  radius_meters: string;
  status: LocationStatus;
  created_at: Date;
  participants: number;
}) {
  return {
    id: location.id,
    alamat: location.alamat,
    latitude: Number(location.latitude),
    longitude: Number(location.longitude),
    radiusMeters: Number(location.radius_meters),
    status: location.status,
    participants: location.participants,
    createdAt: location.created_at,
  };
}

export const staffScheduleDeleteController: RequestHandler = async (request, response, next) => {
  const id = idSchema.safeParse(request.params.id);
  if (!id.success) { response.status(400).json({ code: 'INVALID_SHIFT_ID', message: 'ID shift tidak valid' }); return; }
  try {
    if (!(await StaffScheduleModel.remove(id.data, String(request.session.userId)))) { response.status(404).json({ code: 'SHIFT_NOT_FOUND', message: 'Shift tidak ditemukan' }); return; }
    await runDailyAttendanceCycle();
    response.status(204).send();
  } catch (error) {
    next(error);
  }
};

export const staffLocationsListController: RequestHandler = async (_request, response, next) => {
  try {
    const locations = await LocationModel.findAll();
    response.json({ locations: locations.map(publicLocation) });
  } catch (error) {
    next(error);
  }
};

export const staffLocationDetailController: RequestHandler = async (request, response, next) => {
  try {
    const id = idSchema.safeParse(request.params.id);
    if (!id.success) {
      response.status(400).json({ code: 'INVALID_LOCATION_ID', message: 'ID lokasi tidak valid' });
      return;
    }
    const location = await LocationModel.findById(id.data);
    if (!location) {
      response.status(404).json({ code: 'LOCATION_NOT_FOUND', message: 'Lokasi tidak ditemukan' });
      return;
    }
    response.json({ location: publicLocation(location) });
  } catch (error) {
    next(error);
  }
};

export const staffLocationCreateController: RequestHandler = async (request, response, next) => {
  try {
    const input = locationSchema.safeParse(request.body);
    if (!input.success) {
      response.status(400).json({
        code: 'INVALID_LOCATION_INPUT',
        message: 'Data lokasi tidak valid',
        details: input.error.flatten().fieldErrors,
      });
      return;
    }
    const location = await LocationModel.create({
      ...input.data,
      createdBy: String(request.session.userId),
    });
    response.status(201).json({ location: publicLocation(location) });
  } catch (error) {
    next(error);
  }
};

export const staffLocationUpdateController: RequestHandler = async (request, response, next) => {
  try {
    const id = idSchema.safeParse(request.params.id);
    if (!id.success) {
      response.status(400).json({ code: 'INVALID_LOCATION_ID', message: 'ID lokasi tidak valid' });
      return;
    }
    const input = locationSchema.safeParse(request.body);
    if (!input.success) {
      response.status(400).json({
        code: 'INVALID_LOCATION_INPUT',
        message: 'Data lokasi tidak valid',
        details: input.error.flatten().fieldErrors,
      });
      return;
    }
    const location = await LocationModel.update(id.data, input.data);
    if (!location) {
      response.status(404).json({ code: 'LOCATION_NOT_FOUND', message: 'Lokasi tidak ditemukan' });
      return;
    }
    await runDailyAttendanceCycle();
    response.json({ location: publicLocation(location) });
  } catch (error) {
    next(error);
  }
};

export const staffLocationRemoveController: RequestHandler = async (request, response, next) => {
  try {
    const id = idSchema.safeParse(request.params.id);
    if (!id.success) {
      response.status(400).json({ code: 'INVALID_LOCATION_ID', message: 'ID lokasi tidak valid' });
      return;
    }
    if (!(await LocationModel.remove(id.data))) {
      response.status(404).json({ code: 'LOCATION_NOT_FOUND', message: 'Lokasi tidak ditemukan' });
      return;
    }
    await runDailyAttendanceCycle();
    response.status(204).send();
  } catch (error) {
    next(error);
  }
};
