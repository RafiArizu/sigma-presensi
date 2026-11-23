import { afterAll, describe, expect, it } from 'vitest';
import { pool } from '../config/database.js';
import { LocationModel } from '../models/LocationModel.js';
import { PesertaModel } from '../models/PesertaModel.js';
import { StaffScheduleModel } from '../models/StaffScheduleModel.js';
import { UserModel } from '../models/UserModel.js';

describe('Drizzle model smoke tests', () => {
  it('keeps user model read contract', async () => {
    const users = await UserModel.findAll();
    expect(Array.isArray(users)).toBe(true);
    if (users[0]) expect(await UserModel.findById(users[0].id)).not.toBeNull();
  });

  it('keeps location model read contract', async () => {
    const locations = await LocationModel.findAll();
    expect(Array.isArray(locations)).toBe(true);
    if (locations[0]) {
      const location = await LocationModel.findById(locations[0].id);
      expect(location).not.toBeNull();
      expect(typeof location?.participants).toBe('number');
    }
  });

  it('keeps staff schedule read contract', async () => {
    const staff = await pool.query<{ id: string }>("SELECT id::text AS id FROM sigma_presensi.users WHERE role = 'staff_presensi' AND deleted_at IS NULL ORDER BY id LIMIT 1");
    if (!staff.rows[0]) return;
    const result = await StaffScheduleModel.findAll(staff.rows[0].id);
    expect(Array.isArray(result.schedules)).toBe(true);
    expect(Array.isArray(result.locations)).toBe(true);
  });

  it('keeps staff schedule write guards', async () => {
    const staff = await pool.query<{ id: string }>("SELECT id::text AS id FROM sigma_presensi.users WHERE role = 'staff_presensi' AND deleted_at IS NULL ORDER BY id LIMIT 1");
    if (!staff.rows[0]) return;
    expect(await StaffScheduleModel.create({ name: 'smoke-invalid-location', startTime: '08:00', endTime: '09:00', locationId: -1, status: 'Aktif', staffUserId: staff.rows[0].id })).toBeNull();
    expect(await StaffScheduleModel.update('0', { name: 'smoke-not-found', startTime: '08:00', endTime: '09:00', locationId: -1, status: 'Aktif', staffUserId: staff.rows[0].id })).toBeNull();
  });
  it('keeps peserta model read contract', async () => {
    const users = await UserModel.findAll();
    const pesertaUser = users.find((user) => user.role === 'peserta');
    if (!pesertaUser) return;
    const participant = await PesertaModel.findByUserId(pesertaUser.id);
    if (participant) expect(participant.user_id).toBe(pesertaUser.id);
  });
});

afterAll(async () => {
  await pool.end();
});

