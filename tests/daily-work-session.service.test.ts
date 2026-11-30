import { afterAll, describe, expect, it } from 'vitest';
import { and, eq, inArray } from 'drizzle-orm';
import { pool } from '../config/database.js';
import { db } from '../db/client.js';
import {
  absenseRequestInSigmaPresensi as absenceRequests,
  attendanceRecordsInSigmaPresensi as attendanceRecords,
  pesertaInSigmaPresensi as peserta,
  placementsInSigmaPresensi as placements,
  usersInSigmaPresensi as users,
  workSessionsInSigmaPresensi as workSessions,
} from '../db/schema/schema.js';
import { jakartaWeekdayName, StaffScheduleModel } from '../models/StaffScheduleModel.js';
import { StaffAttendanceCalendarModel } from '../models/StaffAttendanceCalendarModel.js';
import { createStaffParticipant } from '../services/StaffParticipant.service.js';
import {
  closeExpiredWorkSessions,
  ensureTodayWorkSessions,
} from '../services/DailyWorkSession.service.js';

describe('Daily work session generator & expiry closer (single source of truth = active shift)', () => {
  it('generates planned work_sessions idempotently only for active participants on operating shift days without past backfill', async () => {
    const initialShift = await StaffScheduleModel.findActiveShift();
    const staffRow = await pool.query<{ id: string }>(
      "SELECT id::text AS id FROM sigma_presensi.users WHERE role = 'staff_presensi' AND deleted_at IS NULL ORDER BY id LIMIT 1",
    );
    if (!initialShift || !staffRow.rows[0]) return;

    const staffId = staffRow.rows[0].id;
    // Verify test dates in Jakarta timezone: 2099-01-05 is Senin, 2099-01-04 is Minggu.
    expect(jakartaWeekdayName('2099-01-05')).toBe('Senin');
    expect(jakartaWeekdayName('2099-01-04')).toBe('Minggu');

    const startDay = new Date('2099-01-05T00:15:00Z'); // 07:15 WIB on Senin 2099-01-05
    const sundayDay = new Date('2099-01-04T02:00:00Z'); // 09:00 WIB on Minggu 2099-01-04

    let createdPlacementId: string | null = null;
    let createdUserId: number | null = null;

    try {
      const created = await createStaffParticipant(staffId, {
        name: 'Daily Session Auto Test',
        email: `daily.session.${Date.now()}@example.com`,
        phone: '+6281233344455',
        institutionType: 'Sekolah',
        institutionName: 'SMK Daily Test',
        programType: 'PKL',
        startDate: '2099-01-01',
        endDate: '2099-01-10',
      });
      createdPlacementId = created!.placement_id;
      createdUserId = Number(created!.participant_user_id);

      // Activate placement manually since createStaffParticipant marks far-future start dates as 'Selesai' initially.
      await db
        .update(placements)
        .set({ status: 'Aktif' })
        .where(eq(placements.id, BigInt(createdPlacementId)));

      // 1. Sunday (Minggu) must never create work_sessions when active shift excludes Minggu.
      const sundayResult = await ensureTodayWorkSessions(sundayDay, { participantUserIds: [createdUserId] });
      expect(sundayResult.skippedReason).toBe('NON_OPERATING_DAY');
      expect(sundayResult.createdSessions).toBe(0);

      // 2. Operating day (Senin 2099-01-05) creates planned + not_started only for that day (no backfill for 01..04).
      const activeShiftNow = await StaffScheduleModel.findActiveShift();
      if (activeShiftNow?.hari.includes('Senin')) {
        const firstRun = await ensureTodayWorkSessions(startDay, { participantUserIds: [createdUserId] });
        expect(firstRun.workDate).toBe('2099-01-05');
        expect(firstRun.createdSessions).toBe(1);
        expect(firstRun.createdRecords).toBe(1);

        // Idempotent re-run must not duplicate.
        const secondRun = await ensureTodayWorkSessions(startDay, { participantUserIds: [createdUserId] });
        expect(secondRun.createdSessions).toBe(0);
        expect(secondRun.createdRecords).toBe(0);

        const monthBeforeClose = await StaffAttendanceCalendarModel.getParticipantMonthRecap(createdUserId, '2099-01');
        expect(monthBeforeClose?.days.find((d) => d.date === '2099-01-02')?.status).toBe('Tidak Ada Jadwal');
        expect(monthBeforeClose?.days.find((d) => d.date === '2099-01-05')?.status).toBe('Belum Presensi');

        // 3. Checked-in without check-out on operating day shows Belum Presensi Pulang, then after end_at_utc closes to Tidak Hadir while keeping check-in trail.
        const [sessionRow] = await db
          .select({ id: workSessions.id, endAtUtc: workSessions.endAtUtc })
          .from(workSessions)
          .where(and(eq(workSessions.participantUserId, createdUserId), eq(workSessions.workDate, '2099-01-05')))
          .limit(1);

        await db
          .update(workSessions)
          .set({ status: 'in_progress' })
          .where(eq(workSessions.id, sessionRow!.id));
        await db
          .update(attendanceRecords)
          .set({
            status: 'in_progress',
            effectiveCheckInAt: '2099-01-05T01:10:00.000Z',
            isLate: true,
            lateMinutes: 10,
            lateReason: 'Hujan deras',
          })
          .where(eq(attendanceRecords.workSessionId, sessionRow!.id));

        const midDayRecap = await StaffAttendanceCalendarModel.getParticipantMonthRecap(createdUserId, '2099-01');
        const midDayEntry = midDayRecap?.days.find((d) => d.date === '2099-01-05');
        expect(midDayEntry?.status).toBe('Belum Presensi Pulang');
        expect(midDayEntry?.attendance_note).toBe('Sudah presensi masuk, belum melakukan presensi pulang');
        const afterShiftEnd = new Date(new Date(sessionRow!.endAtUtc).getTime() + 60_000);

        const closeResult = await closeExpiredWorkSessions(afterShiftEnd, { participantUserIds: [createdUserId] });
        expect(closeResult.closedAbsentCount).toBe(1);

        const monthAfterClose = await StaffAttendanceCalendarModel.getParticipantMonthRecap(createdUserId, '2099-01');
        const closedDay = monthAfterClose?.days.find((d) => d.date === '2099-01-05');
        expect(closedDay?.status).toBe('Tidak Hadir');
        expect(closedDay?.check_in_at).not.toBeNull();
        expect(closedDay?.is_late).toBe(true);
        expect(closedDay?.late_minutes).toBe(10);
        expect(closedDay?.late_reason).toBe('Hujan deras');
        expect(closedDay?.attendance_note).toBe('Presensi masuk tercatat, tidak melakukan presensi pulang');
      }
    } finally {
      if (createdUserId) {
        await db.delete(absenceRequests).where(eq(absenceRequests.participantUserId, createdUserId));
        const sessionRows = await db
          .select({ id: workSessions.id })
          .from(workSessions)
          .where(eq(workSessions.participantUserId, createdUserId));
        const sessionIds = sessionRows.map((row) => row.id);
        if (sessionIds.length > 0) {
          await db.delete(attendanceRecords).where(inArray(attendanceRecords.workSessionId, sessionIds));
          await db.delete(workSessions).where(inArray(workSessions.id, sessionIds));
        }
      }
      if (createdPlacementId) {
        await db.delete(placements).where(eq(placements.id, BigInt(createdPlacementId)));
      }
      if (createdUserId) {
        await db.delete(peserta).where(eq(peserta.userId, createdUserId));
        await db.delete(users).where(eq(users.id, createdUserId));
      }
    }
  });
});

afterAll(async () => {
  await pool.end();
});
