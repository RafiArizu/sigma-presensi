import type { RequestHandler } from 'express';
import { z } from 'zod';
import { LocationModel, type LocationStatus } from '../../models/LocationModel.js';
import { SuperAdminActivityModel } from '../../models/SuperAdminActivityModel.js';

const idSchema = z.string().regex(/^\d+$/, 'ID lokasi tidak valid');
const createSchema = z.object({ status: z.enum(['Non Aktif', 'Aktif']), alamat: z.string().trim().min(3).max(150), latitude: z.coerce.number().finite().min(-90).max(90), longitude: z.coerce.number().finite().min(-180).max(180), radiusMeters: z.coerce.number().finite().positive().max(10000) });
function publicLocation(location: { id: string; alamat: string; latitude: string; longitude: string; radius_meters: string; status: LocationStatus; created_at: Date; participants: number }) { return { id: location.id, alamat: location.alamat, latitude: Number(location.latitude), longitude: Number(location.longitude), radiusMeters: Number(location.radius_meters), status: location.status, participants: location.participants, createdAt: location.created_at }; }
const list: RequestHandler = async (_request, response, next) => { try { const locations = await LocationModel.findAll(); response.json({ locations: locations.map(publicLocation) }); } catch (error) { next(error); } };
const detail: RequestHandler = async (request, response, next) => { try { const id = idSchema.safeParse(request.params.id); if (!id.success) { response.status(400).json({ code: 'INVALID_LOCATION_ID', message: 'ID lokasi tidak valid' }); return; } const location = await LocationModel.findById(id.data); if (!location) { response.status(404).json({ code: 'LOCATION_NOT_FOUND', message: 'Lokasi tidak ditemukan' }); return; } response.json({ location: publicLocation(location) }); } catch (error) { next(error); } };
const create: RequestHandler = async (request, response, next) => {
  try {
    const input = createSchema.safeParse(request.body);
    if (!input.success) { response.status(400).json({ code: 'INVALID_LOCATION_INPUT', message: 'Data lokasi tidak valid', details: input.error.flatten().fieldErrors }); return; }
    const location = await LocationModel.create({ ...input.data, createdBy: request.session.userId! });
    await SuperAdminActivityModel.record({
      actorUserId: request.session.userId,
      action: 'location_created',
      entityType: 'location',
      entityId: location.id,
      label: `Menambah lokasi ${location.alamat}`,
      category: 'pin',
    });
    response.status(201).json({ location: publicLocation(location) });
  } catch (error) { next(error); }
};
const update: RequestHandler = async (request, response, next) => {
  try {
    const id = idSchema.safeParse(request.params.id);
    if (!id.success) { response.status(400).json({ code: 'INVALID_LOCATION_ID', message: 'ID lokasi tidak valid' }); return; }
    const input = createSchema.safeParse(request.body);
    if (!input.success) { response.status(400).json({ code: 'INVALID_LOCATION_INPUT', message: 'Data lokasi tidak valid', details: input.error.flatten().fieldErrors }); return; }
    const location = await LocationModel.update(id.data, input.data);
    if (!location) { response.status(404).json({ code: 'LOCATION_NOT_FOUND', message: 'Lokasi tidak ditemukan' }); return; }
    await SuperAdminActivityModel.record({
      actorUserId: request.session.userId,
      action: 'location_updated',
      entityType: 'location',
      entityId: location.id,
      label: `Memperbarui lokasi ${location.alamat}`,
      category: 'pin',
    });
    response.json({ location: publicLocation(location) });
  } catch (error) { next(error); }
};
const remove: RequestHandler = async (request, response, next) => {
  try {
    const id = idSchema.safeParse(request.params.id);
    if (!id.success) { response.status(400).json({ code: 'INVALID_LOCATION_ID', message: 'ID lokasi tidak valid' }); return; }
    const existing = await LocationModel.findById(id.data);
    if (!(await LocationModel.remove(id.data))) { response.status(404).json({ code: 'LOCATION_NOT_FOUND', message: 'Lokasi tidak ditemukan' }); return; }
    await SuperAdminActivityModel.record({
      actorUserId: request.session.userId,
      action: 'location_deleted',
      entityType: 'location',
      entityId: id.data,
      label: `Menghapus lokasi ${existing?.alamat ?? id.data}`,
      category: 'pin',
    });
    response.status(204).send();
  } catch (error) { next(error); }
};
export const locationController = { list, detail, create, update, remove };
