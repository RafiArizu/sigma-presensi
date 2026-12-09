import { afterAll, describe, expect, it } from 'vitest';
import { and, eq, inArray } from 'drizzle-orm';
import { pool } from '../config/database.js';
import { db } from '../db/client.js';
import {
  absenseRequestInSigmaPresensi as absenceRequests,
  attendanceRecordsInSigmaPresensi as attendanceRecords,
  locationInSigmaPresensi as locations,
  pesertaInSigmaPresensi as peserta,
  placementsInSigmaPresensi as placements,
  shiftsInSigmaPresensi as shifts,
  usersInSigmaPresensi as users,
  workSessionsInSigmaPresensi as workSessions,
} from '../db/schema/schema.js';
import { PesertaPortalModel } from '../models/PesertaPortalModel.js';
import { jakartaWeekdayName, StaffScheduleModel } from '../models/StaffScheduleModel.js';
import { StaffAttendanceCalendarModel } from '../models/StaffAttendanceCalendarModel.js';
import { jakartaToday } from '../services/accountCredentials.js';
import { createStaffParticipant } from '../services/StaffParticipant.service.js';
import {
  closeExpiredWorkSessions,
  ensureMissedOperatingWorkSessions,
  ensureTodayWorkSessions,
} from '../services/DailyWorkSession.service.js';

async function cleanupParticipant(createdUserId: number | null, createdPlacementId: string | null) {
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
      await cleanupParticipant(createdUserId, createdPlacementId);
    }
  });

  it('catches up missed Saturday operating day when resuming on Monday without backfilling earlier dates', async () => {
    const activeShift = await StaffScheduleModel.findActiveShift();
    const staffRow = await pool.query<{ id: string }>(
      "SELECT id::text AS id FROM sigma_presensi.users WHERE role = 'staff_presensi' AND deleted_at IS NULL ORDER BY id LIMIT 1",
    );
    if (!activeShift || !staffRow.rows[0] || !activeShift.hari.includes('Jumat') || !activeShift.hari.includes('Sabtu')) {
      return;
    }

    expect(jakartaWeekdayName('2099-01-09')).toBe('Jumat');
    expect(jakartaWeekdayName('2099-01-10')).toBe('Sabtu');
    expect(jakartaWeekdayName('2099-01-11')).toBe('Minggu');

    let createdPlacementId: string | null = null;
    let createdUserId: number | null = null;

    try {
      const created = await createStaffParticipant(staffRow.rows[0].id, {
        name: 'Saturday Catchup Test',
        email: `saturday.catchup.${Date.now()}@example.com`,
        phone: '+6281233344466',
        institutionType: 'Sekolah',
        institutionName: 'SMK Catchup Test',
        programType: 'PKL',
        startDate: '2099-01-01',
        endDate: '2099-01-15',
      });
      createdPlacementId = created!.placement_id;
      createdUserId = Number(created!.participant_user_id);

      await db
        .update(placements)
        .set({ status: 'Aktif' })
        .where(eq(placements.id, BigInt(createdPlacementId)));

      const fridayRun = await ensureTodayWorkSessions(new Date('2099-01-09T02:00:00Z'), {
        participantUserIds: [createdUserId],
      });
      expect(fridayRun.createdSessions).toBe(1);

      const mondayWakeup = new Date('2099-01-12T02:00:00Z');
      const catchUp = await ensureMissedOperatingWorkSessions(mondayWakeup, {
        participantUserIds: [createdUserId],
      });
      expect(catchUp.createdSessions).toBe(1);

      await closeExpiredWorkSessions(mondayWakeup, { participantUserIds: [createdUserId] });

      const monthAfterCatchUp = await StaffAttendanceCalendarModel.getParticipantMonthRecap(createdUserId, '2099-01');
      expect(monthAfterCatchUp?.days.find((d) => d.date === '2099-01-08')?.status).toBe('Tidak Ada Jadwal');
      expect(monthAfterCatchUp?.days.find((d) => d.date === '2099-01-10')?.status).toBe('Tidak Hadir');
      expect(monthAfterCatchUp?.days.find((d) => d.date === '2099-01-11')?.status).toBe('Tidak Ada Jadwal');
    } finally {
      await cleanupParticipant(createdUserId, createdPlacementId);
    }
  });

  it('syncs and reopens stale/absent sessions immediately to the latest active shift & location SSOT', async () => {
    const initialShift = await StaffScheduleModel.findActiveShift();
    const staffRow = await pool.query<{ id: string }>(
      "SELECT id::text AS id FROM sigma_presensi.users WHERE role = 'staff_presensi' AND deleted_at IS NULL ORDER BY id LIMIT 1",
    );
    const activeLocRow = await db
      .select({ id: locations.id })
      .from(locations)
      .where(eq(locations.status, 'Aktif'))
      .limit(1);
    if (!staffRow.rows[0] || !activeLocRow[0]) return;

    const staffId = staffRow.rows[0].id;
    const locationId = activeLocRow[0].id;
    const today = jakartaToday();
    const todayDay = jakartaWeekdayName(today);
    let createdPlacementId: string | null = null;
    let createdUserId: number | null = null;
    let shortShiftId: string | null = null;
    let openShiftId: string | null = null;

    try {
      const created = await createStaffParticipant(staffId, {
        name: 'SSOT Shift Sync Test',
        email: `ssot.sync.${Date.now()}@example.com`,
        phone: '+6281233344499',
        institutionType: 'Sekolah',
        institutionName: 'SMK SSOT Test',
        programType: 'PKL',
        startDate: today,
        endDate: '2099-12-31',
      });
      createdPlacementId = created!.placement_id;
      createdUserId = Number(created!.participant_user_id);

      // 1. Activate a short expired shift (00:00-00:01) on a Senin/Selasa operating day (2099-01-05) & close it as absent.
      shortShiftId = await StaffScheduleModel.create({
        name: 'SSOT Expired Shift',
        days: ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'],
        startTime: '00:00',
        endTime: '00:01',
        locationId,
        status: 'Aktif',
        staffUserId: staffId,
      });
      expect(shortShiftId).not.toBeNull();

      const afterShortExpired = new Date('2099-01-05T02:05:00Z'); // 09:05 WIB on Senin 2099-01-05
      await ensureTodayWorkSessions(afterShortExpired, { participantUserIds: [createdUserId] });
      await closeExpiredWorkSessions(afterShortExpired, { participantUserIds: [createdUserId] });

      const closedRecap = await StaffAttendanceCalendarModel.getParticipantMonthRecap(createdUserId, '2099-01');
      expect(closedRecap?.days.find((d) => d.date === '2099-01-05')?.status).toBe('Tidak Hadir');

      // Also mark today's session closed under the expired shift if today is Senin-Sabtu.
      if (todayDay !== 'Minggu') {
        const afterTodayShort = new Date(`${today}T00:02:00+07:00`);
        await ensureTodayWorkSessions(afterTodayShort, { participantUserIds: [createdUserId] });
        await closeExpiredWorkSessions(new Date(`${today}T00:03:00+07:00`), { participantUserIds: [createdUserId] });
      }

      // 2. Switch active shift to full-day open shift (00:00-23:59) with custom tolerance 15 min -> must reopen & resync.
      openShiftId = await StaffScheduleModel.create({
        name: 'SSOT Open Shift',
        days: ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'],
        startTime: '00:00',
        endTime: '23:59',
        lateToleranceMinutes: 15,
        allowCheckoutOutsideRadius: false,
        locationId,
        status: 'Aktif',
        staffUserId: staffId,
      });
      expect(openShiftId).not.toBeNull();

      await ensureTodayWorkSessions(afterShortExpired, { participantUserIds: [createdUserId] });
      const reopenedRecap = await StaffAttendanceCalendarModel.getParticipantMonthRecap(createdUserId, '2099-01');
      expect(reopenedRecap?.days.find((d) => d.date === '2099-01-05')?.status).toBe('Belum Presensi');

      const [syncedSession] = await db
        .select({
          shiftId: workSessions.shiftId,
          status: workSessions.status,
          policySnapshot: workSessions.policySnapshot,
        })
        .from(workSessions)
        .where(and(eq(workSessions.participantUserId, createdUserId), eq(workSessions.workDate, '2099-01-05')))
        .limit(1);
      expect(syncedSession?.shiftId).toBe(Number(openShiftId));
      expect(syncedSession?.status).toBe('planned');
      expect(syncedSession?.policySnapshot).toMatchObject({
        shift_id: openShiftId,
        late_tolerance_minutes: 15,
        allow_checkout_outside_radius: false,
      });

      if (todayDay !== 'Minggu') {
        const todayState = await PesertaPortalModel.getTodayState(createdUserId);
        expect(todayState.status).toBe('Belum Presensi');
        expect(todayState.active_shift?.shift_id).toBe(openShiftId);
        expect(todayState.active_shift?.nama_shift).toBe('SSOT Open Shift');
      }

      // 3. Removing Senin from active shift clears untouched planned session on 2099-01-05 (non-operating day).
      await StaffScheduleModel.update(openShiftId!, {
        name: 'SSOT Open Shift',
        days: ['Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'],
        startTime: '00:00',
        endTime: '23:59',
        lateToleranceMinutes: 15,
        allowCheckoutOutsideRadius: false,
        locationId,
        status: 'Aktif',
        staffUserId: staffId,
      });
      await ensureTodayWorkSessions(afterShortExpired, { participantUserIds: [createdUserId] });
      const nonOperatingRecap = await StaffAttendanceCalendarModel.getParticipantMonthRecap(createdUserId, '2099-01');
      expect(nonOperatingRecap?.days.find((d) => d.date === '2099-01-05')?.status).toBe('Tidak Ada Jadwal');
    } finally {
      await cleanupParticipant(createdUserId, createdPlacementId);
      if (openShiftId) {
        await db.delete(shifts).where(eq(shifts.id, Number(openShiftId)));
      }
      if (shortShiftId) {
        await db.delete(shifts).where(eq(shifts.id, Number(shortShiftId)));
      }
      if (initialShift) {
        await db.update(shifts).set({ status: 'Aktif' }).where(eq(shifts.id, Number(initialShift.shift_id)));
      }
    }
  });
});

afterAll(async () => {
  await pool.end();
});
