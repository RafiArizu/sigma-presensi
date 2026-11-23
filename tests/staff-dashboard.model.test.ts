import { afterAll, describe, expect, it } from 'vitest';
import { pool } from '../config/database.js';
import { StaffDashboardModel } from '../models/StaffDashboardModel.js';

describe('Staff dashboard Drizzle model', () => {
  it('keeps metrics and list response shape', async () => {
    const staff = await pool.query<{ id: string }>("SELECT id::text AS id FROM sigma_presensi.users WHERE role = 'staff_presensi' AND deleted_at IS NULL ORDER BY id LIMIT 1");
    if (!staff.rows[0]) return;
    const result = await StaffDashboardModel.getStats(staff.rows[0].id);
    expect(result.metrics).toEqual(expect.objectContaining({ participants: expect.any(Number), checkedIn: expect.any(Number), notPresent: expect.any(Number), pendingRequests: expect.any(Number) }));
    expect(result.attendance).toEqual(expect.any(Array));
    expect(result.absentParticipants).toEqual(expect.any(Array));
  });
});

afterAll(async () => { await pool.end(); });
