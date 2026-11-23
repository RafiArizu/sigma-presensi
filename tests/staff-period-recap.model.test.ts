import { afterAll, describe, expect, it } from 'vitest';
import { pool } from '../config/database.js';
import { StaffPeriodRecapModel } from '../models/StaffPeriodRecapModel.js';

describe('Staff attendance recap Drizzle model', () => {
  it('keeps recap row shape and ordering contract', async () => {
    const staff = await pool.query<{ id: string }>("SELECT id::text AS id FROM sigma_presensi.users WHERE role = 'staff_presensi' AND deleted_at IS NULL ORDER BY id LIMIT 1");
    if (!staff.rows[0]) return;
    const rows = await StaffPeriodRecapModel.findRows(Number(staff.rows[0].id), '2020-01-01', '2099-12-31');
    expect(Array.isArray(rows)).toBe(true);
    for (const row of rows) {
      expect(row).toEqual(expect.objectContaining({
        work_date: expect.any(String),
        participant_name: expect.any(String),
        institution_type: expect.any(String),
        institution_name: expect.any(String),
        program_type: expect.any(String),
        attendance_status: expect.stringMatching(/^(Hadir|Tidak Hadir|Belum Presensi)$/),
      }));
      expect(row.check_in_at === null || typeof row.check_in_at === 'string').toBe(true);
      expect(row.check_out_at === null || typeof row.check_out_at === 'string').toBe(true);
    }
    for (let index = 1; index < rows.length; index += 1) {
      expect(`${rows[index - 1].work_date}|${rows[index - 1].participant_name}` <= `${rows[index].work_date}|${rows[index].participant_name}` || rows[index - 1].work_date > rows[index].work_date).toBe(true);
    }
  });
});

afterAll(async () => { await pool.end(); });

