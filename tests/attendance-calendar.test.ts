import { afterAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { pool } from '../config/database.js';
import { db } from '../db/client.js';
import {
  attendanceRecordsInSigmaPresensi as attendanceRecords,
  auditEventsInSigmaPresensi as auditEvents,
  pesertaInSigmaPresensi as peserta,
  placementsInSigmaPresensi as placements,
  shiftsInSigmaPresensi as shifts,
  usersInSigmaPresensi as users,
  workSessionsInSigmaPresensi as workSessions,
} from '../db/schema/schema.js';
import {
  buildParticipantActivityProfile,
  findMatchingInactiveInterval,
  getMonthDateRange,
  jakartaTodayDate,
  resolveCalendarDayStatus,
  StaffAttendanceCalendarModel,
} from '../models/StaffAttendanceCalendarModel.js';
import { UserModel } from '../models/UserModel.js';
import { createStaffParticipant } from '../services/StaffParticipant.service.js';
import { staffAttendanceCalendarController } from '../controllers/staff/StaffAttendanceCalendar.controller.js';

describe('Staff attendance monthly calendar model & controller', () => {
  it('computes month date ranges accurately including leap years', () => {
    expect(getMonthDateRange('2026-11')).toEqual({ startDate: '2026-11-01', endDate: '2026-11-30', daysInMonth: 30 });
    expect(getMonthDateRange('2026-02')).toEqual({ startDate: '2026-02-01', endDate: '2026-02-28', daysInMonth: 28 });
    expect(getMonthDateRange('2024-02')).toEqual({ startDate: '2024-02-01', endDate: '2024-02-29', daysInMonth: 29 });
  });

  it('resolves calendar day statuses strictly from completed check-in+check-out and preserves pending checkout vs absent', () => {
    expect(resolveCalendarDayStatus({ hasCheckIn: true, hasCheckOut: true, hasApprovedLeave: false, hasSession: true, recordStatus: 'completed' })).toBe('Hadir');
    expect(resolveCalendarDayStatus({ hasCheckIn: true, hasCheckOut: false, hasApprovedLeave: false, hasSession: true, recordStatus: 'in_progress', isToday: true })).toBe('Belum Presensi Pulang');
    expect(resolveCalendarDayStatus({ hasCheckIn: true, hasCheckOut: false, hasApprovedLeave: false, hasSession: true, recordStatus: 'in_progress', isToday: false })).toBe('Belum Presensi Pulang');
    expect(resolveCalendarDayStatus({ hasCheckIn: true, hasCheckOut: false, hasApprovedLeave: false, hasSession: true, recordStatus: 'absent', isToday: false })).toBe('Tidak Hadir');
    expect(resolveCalendarDayStatus({ hasCheckIn: false, hasCheckOut: false, hasApprovedLeave: false, hasSession: true, recordStatus: 'completed' })).toBe('Hadir');
    expect(resolveCalendarDayStatus({ hasCheckIn: false, hasApprovedLeave: true, hasSession: false, recordStatus: null })).toBe('Izin');
    expect(resolveCalendarDayStatus({ hasCheckIn: false, hasApprovedLeave: false, hasSession: true, recordStatus: 'absent' })).toBe('Tidak Hadir');
    expect(resolveCalendarDayStatus({ hasCheckIn: false, hasApprovedLeave: false, hasSession: true, recordStatus: 'not_started' })).toBe('Belum Presensi');
    expect(resolveCalendarDayStatus({ hasCheckIn: false, hasApprovedLeave: false, hasSession: false, recordStatus: null })).toBe('Tidak Ada Jadwal');
    expect(resolveCalendarDayStatus({ hasCheckIn: false, hasApprovedLeave: false, hasSession: false, recordStatus: null, isHoliday: true })).toBe('Libur');
    expect(resolveCalendarDayStatus({ hasCheckIn: false, hasApprovedLeave: false, hasSession: false, recordStatus: null, isBeforeStartDate: true, isHoliday: true })).toBe('Libur');
    expect(resolveCalendarDayStatus({ hasCheckIn: true, hasCheckOut: true, hasApprovedLeave: false, hasSession: true, recordStatus: 'completed', isHoliday: true })).toBe('Hadir');
    expect(resolveCalendarDayStatus({ hasCheckIn: false, hasApprovedLeave: false, hasSession: false, recordStatus: null, isAccountInactive: true, isHoliday: true })).toBe('Non Aktif');
  });

  it('stops attendance history when participant is Non Aktif and excludes skipped days from Tidak Hadir after reactivation', () => {
    const deactivatedAndReactivated = buildParticipantActivityProfile({
      startDate: '2026-11-01',
      endDate: '2026-11-30',
      today: '2026-11-28',
      userStatus: 'active',
      placementStatus: 'Aktif',
      userUpdatedAt: '2026-11-18T02:00:00Z',
      statusEvents: [
        {
          action: 'participant_account_status_changed',
          safeChanges: { previousStatus: 'active', nextStatus: 'inactive', effectiveDate: '2026-11-10' },
          occurredAt: '2026-11-10T03:00:00Z',
        },
        {
          action: 'participant_account_status_changed',
          safeChanges: { previousStatus: 'inactive', nextStatus: 'active', effectiveDate: '2026-11-18' },
          occurredAt: '2026-11-18T02:00:00Z',
        },
      ],
    });

    expect(deactivatedAndReactivated.accountStatus).toBe('Aktif');
    expect(deactivatedAndReactivated.intervals).toEqual([
      { from: '2026-11-10', until: '2026-11-18', reason: 'Akun dinonaktifkan oleh staff', kind: 'account' },
    ]);

    const skippedDayMatch = findMatchingInactiveInterval('2026-11-12', deactivatedAndReactivated.intervals);
    expect(skippedDayMatch).not.toBeNull();
    expect(resolveCalendarDayStatus({
      hasCheckIn: false,
      hasApprovedLeave: false,
      hasSession: true,
      recordStatus: 'absent',
      isAccountInactive: Boolean(skippedDayMatch),
      isDeactivationBoundaryDay: false,
    })).toBe('Non Aktif');

    // On deactivation boundary day itself, completed attendance stays Hadir while absent/no check-in becomes Non Aktif.
    const boundaryMatch = findMatchingInactiveInterval('2026-11-10', deactivatedAndReactivated.intervals);
    expect(resolveCalendarDayStatus({
      hasCheckIn: true,
      hasCheckOut: true,
      hasApprovedLeave: false,
      hasSession: true,
      recordStatus: 'completed',
      isAccountInactive: Boolean(boundaryMatch),
      isDeactivationBoundaryDay: true,
    })).toBe('Hadir');
    expect(resolveCalendarDayStatus({
      hasCheckIn: false,
      hasApprovedLeave: false,
      hasSession: true,
      recordStatus: 'absent',
      isAccountInactive: Boolean(boundaryMatch),
      isDeactivationBoundaryDay: true,
    })).toBe('Non Aktif');

    // Reactivated day resumes normal tracking.
    expect(findMatchingInactiveInterval('2026-11-18', deactivatedAndReactivated.intervals)).toBeNull();
    expect(resolveCalendarDayStatus({
      hasCheckIn: false,
      hasApprovedLeave: false,
      hasSession: true,
      recordStatus: 'absent',
      isAccountInactive: false,
    })).toBe('Tidak Hadir');

    // Finished prakerin participant remains viewable as Non Aktif and stops history after endDate.
    const finishedProfile = buildParticipantActivityProfile({
      startDate: '2026-11-01',
      endDate: '2026-11-15',
      today: '2026-11-28',
      userStatus: 'active',
      placementStatus: 'Selesai',
      userUpdatedAt: '2026-11-01T01:00:00Z',
      statusEvents: [],
    });
    expect(finishedProfile.accountStatus).toBe('Non Aktif');
    expect(finishedProfile.inactiveReason).toBe('Selesai prakerin');
    expect(finishedProfile.inactiveSince).toBe('2026-11-16');
    expect(findMatchingInactiveInterval('2026-11-15', finishedProfile.intervals)).toBeNull();
    expect(findMatchingInactiveInterval('2026-11-16', finishedProfile.intervals)).not.toBeNull();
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

  it('keeps Non Aktif participant recap viewable in DB and preserves skipped days after reactivation', async () => {
    const staffRow = await db.select({ id: users.id }).from(users).where(eq(users.role, 'staff_presensi')).limit(1);
    const shiftRow = await db.select({ id: shifts.id, locationId: shifts.locationId }).from(shifts).limit(1);
    if (!staffRow[0]) return;

    const staffId = String(staffRow[0].id);
    const today = jakartaTodayDate();
    const currentMonth = today.slice(0, 7);
    const { startDate, endDate } = getMonthDateRange(currentMonth);
    let createdPlacementId: string | null = null;
    let createdUserId: number | null = null;
    const createdSessionIds: number[] = [];

    try {
      const testEmail = `rekap.nonaktif.${Date.now()}@example.com`;
      const created = await createStaffParticipant(staffId, {
        name: 'Rekap Non Aktif Test',
        email: testEmail,
        phone: '081234567891',
        institutionType: 'Sekolah',
        institutionName: 'SMK Test Recap',
        programType: 'PKL',
        startDate,
        endDate,
      });
      expect(created).not.toBeNull();
      createdPlacementId = created!.placement_id;
      createdUserId = Number(created!.participant_user_id);

      // Deactivate user via UserModel.update -> logs audit event, then verify calendar still shows recap.
      await UserModel.update(String(createdUserId), {
        userName: created!.user_name,
        accountName: created!.participant_name,
        email: testEmail,
        phone: created!.phone,
        role: 'peserta',
        status: 'inactive',
        actorUserId: staffId,
      });

      const inactiveRecap = await StaffAttendanceCalendarModel.getParticipantMonthRecap(createdUserId, currentMonth);
      expect(inactiveRecap?.selectedParticipant?.account_status).toBe('Non Aktif');
      expect(inactiveRecap?.summary.tidakHadir).toBe(0);

      // Simulate an absent record created during the inactive window, then verify status remains Non Aktif.
      if (shiftRow[0]) {
        const [session] = await db
          .insert(workSessions)
          .values({
            shiftId: shiftRow[0].id,
            participantUserId: createdUserId,
            policySnapshot: { source: 'test' },
            locationId: shiftRow[0].locationId,
            workDate: today,
            startAtUtc: `${today}T01:00:00Z`,
            endAtUtc: `${today}T10:00:00Z`,
            timezone: 'Asia/Jakarta',
            status: 'planned',
          })
          .returning({ id: workSessions.id });
        if (session) {
          createdSessionIds.push(session.id);
          await db.insert(attendanceRecords).values({
            workSessionId: session.id,
            status: 'absent',
          });
          const whileInactive = await StaffAttendanceCalendarModel.getParticipantMonthRecap(createdUserId, currentMonth);
          const todayWhileInactive = whileInactive?.days.find((d) => d.date === today);
          expect(todayWhileInactive?.status).toBe('Non Aktif');
          expect(whileInactive?.summary.tidakHadir).toBe(0);
        }
      }

      // Reactivate user and confirm account_status returns to Aktif.
      await UserModel.update(String(createdUserId), {
        userName: created!.user_name,
        accountName: created!.participant_name,
        email: testEmail,
        phone: created!.phone,
        role: 'peserta',
        status: 'active',
        actorUserId: staffId,
      });

      const reactivatedRecap = await StaffAttendanceCalendarModel.getParticipantMonthRecap(createdUserId, currentMonth);
      expect(reactivatedRecap?.selectedParticipant?.account_status).toBe('Aktif');
    } finally {
      for (const sessionId of createdSessionIds) {
        await db.delete(attendanceRecords).where(eq(attendanceRecords.workSessionId, sessionId));
        await db.delete(workSessions).where(eq(workSessions.id, sessionId));
      }
      if (createdPlacementId) {
        await db.delete(placements).where(eq(placements.id, BigInt(createdPlacementId)));
      }
      if (createdUserId) {
        await db.delete(auditEvents).where(and(eq(auditEvents.entityType, 'participant_account'), eq(auditEvents.entityId, String(createdUserId))));
        await db.delete(peserta).where(eq(peserta.userId, createdUserId));
        await db.delete(users).where(eq(users.id, createdUserId));
      }
    }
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
