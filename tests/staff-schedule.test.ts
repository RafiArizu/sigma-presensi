import { afterAll, describe, expect, it } from 'vitest';
import { and, eq, isNull } from 'drizzle-orm';
import { pool } from '../config/database.js';
import { db } from '../db/client.js';
import { locationInSigmaPresensi as locations, shiftsInSigmaPresensi as shifts, usersInSigmaPresensi as users } from '../db/schema/schema.js';
import { staffScheduleCreateController } from '../controllers/admin/StaffSchedule.controller.js';
import { normalizeShiftDays, StaffScheduleModel } from '../models/StaffScheduleModel.js';

describe('Staff schedule hari, flexible hours, and single active shift', () => {
  it('normalizes days to Senin-Sabtu order and defaults to Senin-Sabtu', () => {
    expect(normalizeShiftDays(['Jumat', 'Senin', 'Sabtu'])).toEqual(['Senin', 'Jumat', 'Sabtu']);
    expect(normalizeShiftDays(['Minggu'])).toEqual(['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu']);
    expect(normalizeShiftDays()).toEqual(['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu']);
  });

  it('rejects Minggu, empty days, and endTime <= startTime while allowing flexible hours', async () => {
    const runValidation = async (body: Record<string, unknown>) => {
      let statusCode = 200;
      let payload: unknown = null;
      await staffScheduleCreateController(
        { body, session: { userId: 1 } } as never,
        {
          status(code: number) { statusCode = code; return this; },
          json(data: unknown) { payload = data; return this; },
        } as never,
        () => {},
      );
      return { statusCode, payload };
    };

    expect((await runValidation({ name: 'Shift Minggu', days: ['Minggu'], startTime: '08:00', endTime: '17:00', locationId: 1, status: 'Aktif' })).statusCode).toBe(400);
    expect((await runValidation({ name: 'Shift Kosong', days: [], startTime: '08:00', endTime: '17:00', locationId: 1, status: 'Aktif' })).statusCode).toBe(400);
    expect((await runValidation({ name: 'Shift Terbalik', days: ['Senin'], startTime: '17:00', endTime: '08:00', locationId: 1, status: 'Aktif' })).statusCode).toBe(400);
    expect((await runValidation({ name: 'Shift Telat Negatif', lateToleranceMinutes: -1, startTime: '08:00', endTime: '17:00', locationId: 1, status: 'Aktif' })).statusCode).toBe(400);
    expect((await runValidation({ name: 'Shift Lokasi Invalid', startTime: '07:00', endTime: '18:30', locationId: 999999999, status: 'Aktif' })).payload).toMatchObject({ code: 'INVALID_SHIFT_LOCATION' });
  });

  it('stores hari and flexible hours in DB while guaranteeing single active shift', async () => {
    const staffRow = await db.select({ id: users.id }).from(users).where(and(eq(users.role, 'staff_presensi'), isNull(users.deletedAt))).limit(1);
    const locRow = await db.select({ id: locations.id }).from(locations).where(and(eq(locations.status, 'Aktif'), isNull(locations.deletedAt))).limit(1);
    if (!staffRow[0] || !locRow[0]) return;

    const staffId = String(staffRow[0].id);
    const locationId = locRow[0].id;
    const previousActive = await StaffScheduleModel.findActiveShift();
    let createdShiftId: string | null = null;

    try {
      createdShiftId = await StaffScheduleModel.create({
        name: 'Shift Test Fleksibel',
        startTime: '07:00',
        endTime: '18:30',
        locationId,
        status: 'Aktif',
        staffUserId: staffId,
      });
      expect(createdShiftId).not.toBeNull();

      const activeAfterCreate = await StaffScheduleModel.findActiveShift();
      expect(activeAfterCreate?.shift_id).toBe(createdShiftId);
      expect(activeAfterCreate?.hari).toEqual(['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu']);
      expect(activeAfterCreate?.late_tolerance_minutes).toBe(5);
      expect(activeAfterCreate?.allow_checkout_outside_radius).toBe(true);

      await StaffScheduleModel.update(createdShiftId!, {
        name: 'Shift Test Fleksibel',
        startTime: '07:00',
        endTime: '18:30',
        lateToleranceMinutes: 15,
        allowCheckoutOutsideRadius: false,
        locationId,
        status: 'Aktif',
        staffUserId: staffId,
      });

      const updatedActive = await StaffScheduleModel.findActiveShift();
      expect(updatedActive?.late_tolerance_minutes).toBe(15);
      expect(updatedActive?.allow_checkout_outside_radius).toBe(false);

      const all = await StaffScheduleModel.findAll(staffId);
      const activeCount = all.schedules.filter((item) => item.shift_status === 'Aktif').length;
      expect(activeCount).toBe(1);
    } finally {
      if (createdShiftId) {
        await db.delete(shifts).where(eq(shifts.id, Number(createdShiftId)));
      }
      if (previousActive) {
        await db.update(shifts).set({ status: 'Aktif' }).where(eq(shifts.id, Number(previousActive.shift_id)));
      }
    }
  });
});

afterAll(async () => {
  await pool.end();
});
