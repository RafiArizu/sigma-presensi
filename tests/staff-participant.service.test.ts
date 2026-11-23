import { afterAll, describe, expect, it } from 'vitest';
import { pool } from '../config/database.js';
import { listStaffParticipants, findStaffParticipant, updateStaffParticipant, removeStaffParticipant } from '../services/StaffParticipant.service.js';

describe('Staff participant Drizzle service smoke tests', () => {
  it('keeps participant list and not-found contracts', async () => {
    const staff = await pool.query<{ id: string }>("SELECT id::text AS id FROM sigma_presensi.users WHERE role = 'staff_presensi' AND deleted_at IS NULL ORDER BY id LIMIT 1");
    if (!staff.rows[0]) return;
    const rows = await listStaffParticipants(staff.rows[0].id);
    expect(Array.isArray(rows)).toBe(true);
    expect(await findStaffParticipant(staff.rows[0].id, '0')).toBeNull();
  });

  it('keeps safe write guards without changing data', async () => {
    const staff = await pool.query<{ id: string }>("SELECT id::text AS id FROM sigma_presensi.users WHERE role = 'staff_presensi' AND deleted_at IS NULL ORDER BY id LIMIT 1");
    if (!staff.rows[0]) return;
    const input = { name: 'smoke', phone: '000', institutionType: 'Sekolah' as const, institutionName: 'Smoke', programType: 'PKL' as const, startDate: '2026-01-01', endDate: '2026-01-02' };
    expect(await updateStaffParticipant(staff.rows[0].id, '0', input)).toBeNull();
    expect(await removeStaffParticipant(staff.rows[0].id, '0')).toBe(false);
  });
});

afterAll(async () => { await pool.end(); });
