import { afterAll, describe, expect, it } from 'vitest';
import { pool } from '../config/database.js';
import { getMonthDateRange, StaffAttendanceCalendarModel } from '../models/StaffAttendanceCalendarModel.js';
import { staffAttendanceCalendarController } from '../controllers/admin/StaffAttendanceCalendar.controller.js';

describe('Staff attendance monthly calendar model & controller', () => {
  it('computes month date ranges accurately including leap years', () => {
    expect(getMonthDateRange('2026-11')).toEqual({ startDate: '2026-11-01', endDate: '2026-11-30', daysInMonth: 30 });
    expect(getMonthDateRange('2026-02')).toEqual({ startDate: '2026-02-01', endDate: '2026-02-28', daysInMonth: 28 });
    expect(getMonthDateRange('2024-02')).toEqual({ startDate: '2024-02-01', endDate: '2024-02-29', daysInMonth: 29 });
  });

  it('lists managed participants and builds full month calendar grid data', async () => {
    const participants = await StaffAttendanceCalendarModel.listManagedParticipants();
    expect(Array.isArray(participants)).toBe(true);

    const recap = await StaffAttendanceCalendarModel.getParticipantMonthRecap(null, '2026-11');
    expect(recap).not.toBeNull();
    expect(recap?.month).toBe('2026-11');
    if (participants.length > 0) {
      expect(recap?.selectedParticipant).not.toBeNull();
      expect(recap?.days).toHaveLength(30);
      expect(recap?.days[0]?.day).toBe(1);
      expect(recap?.days[29]?.day).toBe(30);
    }

    await expect(StaffAttendanceCalendarModel.getParticipantMonthRecap(999999999, '2026-11')).resolves.toBeNull();
  });

  it('rejects invalid month or participant query parameters in controller', async () => {
    let statusCode = 200;
    let payload: unknown = null;
    const response = {
      status(code: number) {
        statusCode = code;
        return this;
      },
      json(body: unknown) {
        payload = body;
        return this;
      },
    };

    await staffAttendanceCalendarController(
      { query: { month: '2026-13' } } as never,
      response as never,
      () => {},
    );
    expect(statusCode).toBe(400);
    expect(payload).toMatchObject({ code: 'INVALID_CALENDAR_QUERY' });

    statusCode = 200;
    payload = null;
    await staffAttendanceCalendarController(
      { query: { participant_user_id: 'not-a-number', month: '2026-11' } } as never,
      response as never,
      () => {},
    );
    expect(statusCode).toBe(400);
    expect(payload).toMatchObject({ code: 'INVALID_CALENDAR_QUERY' });
  });
});

afterAll(async () => {
  await pool.end();
});
