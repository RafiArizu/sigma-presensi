import { afterAll, describe, expect, it } from 'vitest';
import { and, eq, inArray } from 'drizzle-orm';
import { pool } from '../config/database.js';
import { db } from '../db/client.js';
import {
  absenseDecisionsInSigmaPresensi as absenceDecisions,
  absenseRequestInSigmaPresensi as absenceRequests,
  attendanceInSigmaPresensi as attendance,
  attendanceRecordsInSigmaPresensi as attendanceRecords,
  auditEventsInSigmaPresensi as auditEvents,
  pesertaInSigmaPresensi as peserta,
  placementsInSigmaPresensi as placements,
  usersInSigmaPresensi as users,
  workSessionsInSigmaPresensi as workSessions,
} from '../db/schema/schema.js';
import { StaffDashboardModel } from '../models/StaffDashboardModel.js';
import { StaffAttendanceCalendarModel } from '../models/StaffAttendanceCalendarModel.js';
import { staffDashboardStatsController, staffTodayAttendanceUpdateController } from '../controllers/staff/StaffDashboard.controller.js';
import { updateParticipantTodayAttendance } from '../services/StaffTodayAttendance.service.js';
import { createStaffParticipant } from '../services/StaffParticipant.service.js';
import { jakartaToday } from '../services/accountCredentials.js';

describe('Staff dashboard Drizzle model & today attendance management', () => {
  it('keeps metrics and list response shape including todayParticipants', async () => {
    const staff = await pool.query<{ id: string }>("SELECT id::text AS id FROM sigma_presensi.users WHERE role = 'staff_presensi' AND deleted_at IS NULL ORDER BY id LIMIT 1");
    if (!staff.rows[0]) return;
    const result = await StaffDashboardModel.getStats(staff.rows[0].id);
    expect(result.metrics).toEqual(expect.objectContaining({ participants: expect.any(Number), checkedIn: expect.any(Number), notPresent: expect.any(Number), pendingRequests: expect.any(Number) }));
    expect(result.attendance).toEqual(expect.any(Array));
    expect(result.absentParticipants).toEqual(expect.any(Array));
    expect(result.todayParticipants).toEqual(expect.any(Array));
    if (result.todayParticipants[0]) {
      expect(result.todayParticipants[0]).toEqual(expect.objectContaining({
        participant_user_id: expect.any(String),
        name: expect.any(String),
        status: expect.stringMatching(/^(Hadir|Hadir \(Telat\)|Belum Presensi Pulang|Izin|Tidak Hadir|Belum Presensi)$/),
        is_late: expect.any(Boolean),
        late_minutes: expect.any(Number),
      }));
    }

    const dated = await StaffDashboardModel.getStats(staff.rows[0].id, '2026-12-09');
    expect(dated.selectedDate).toBe('2026-12-09');
    expect(dated.todayDate).toBe(jakartaToday());
    expect(dated.todayParticipants).toEqual(expect.any(Array));

    let invalidDateStatus = 200;
    let invalidDatePayload: unknown = null;
    await staffDashboardStatsController(
      { query: { date: '2026-99-99' }, session: { userId: staff.rows[0].id } } as never,
      {
        status(code: number) { invalidDateStatus = code; return this; },
        json(data: unknown) { invalidDatePayload = data; return this; },
      } as never,
      () => {},
    );
    expect(invalidDateStatus).toBe(400);
    expect(invalidDatePayload).toMatchObject({ code: 'INVALID_DATE_QUERY' });
  });

  it('rejects invalid participant id or late status missing lateMinutes/reason in controller', async () => {
    const runController = async (participantUserId: string, body: Record<string, unknown>) => {
      let statusCode = 200;
      let payload: unknown = null;
      const res = {
        status(code: number) {
          statusCode = code;
          return this;
        },
        json(data: unknown) {
          payload = data;
          return this;
        },
      };

      await staffTodayAttendanceUpdateController(
        { params: { participantUserId }, body, auth: { userId: '1' } } as never,
        res as never,
        () => {},
      );
      return { statusCode, payload };
    };

    const badId = await runController('abc', { status: 'hadir' });
    expect(badId.statusCode).toBe(400);
    expect(badId.payload).toMatchObject({ code: 'INVALID_PARTICIPANT_ID' });

    const missingLateMinutes = await runController('1', { status: 'hadir_telat', reason: 'Macet' });
    expect(missingLateMinutes.statusCode).toBe(400);
    expect(missingLateMinutes.payload).toMatchObject({ code: 'INVALID_ATTENDANCE_UPDATE' });

    const exceededLateMinutes = await runController('1', { status: 'hadir_telat', lateMinutes: 721, reason: 'Macet' });
    expect(exceededLateMinutes.statusCode).toBe(400);
    expect(exceededLateMinutes.payload).toMatchObject({ code: 'INVALID_ATTENDANCE_UPDATE' });

    const missingLateReason = await runController('1', { status: 'hadir_telat', lateMinutes: 15, reason: '   ' });
    expect(missingLateReason.statusCode).toBe(400);
    expect(missingLateReason.payload).toMatchObject({ code: 'INVALID_ATTENDANCE_UPDATE' });

    const missingCheckoutLocation = await runController('1', { attendanceMode: 'check_out' });
    expect(missingCheckoutLocation.statusCode).toBe(400);
    expect(missingCheckoutLocation.payload).toMatchObject({ code: 'INVALID_ATTENDANCE_UPDATE' });
  });

  it('updates today attendance across Hadir, Hadir (Telat), Izin, and Tidak Hadir and reflects in Dashboard and Calendar', async () => {
    const staffRow = await pool.query<{ id: string }>("SELECT id::text AS id FROM sigma_presensi.users WHERE role = 'staff_presensi' AND deleted_at IS NULL ORDER BY id LIMIT 1");
    if (!staffRow.rows[0]) return;
    const staffId = staffRow.rows[0].id;
    const today = jakartaToday();
    const todayUtc = new Date(`${today}T00:00:00Z`);
    const twoDaysAgo = new Date(todayUtc.getTime() - 2 * 86_400_000).toISOString().slice(0, 10);
    const tomorrow = new Date(todayUtc.getTime() + 86_400_000).toISOString().slice(0, 10);
    const currentMonth = today.slice(0, 7);

    let createdPlacementId: string | null = null;
    let createdUserId: number | null = null;

    try {
      const created = await createStaffParticipant(staffId, {
        name: 'Today Manage Test',
        email: `today.manage.${Date.now()}@example.com`,
        phone: '+6281299988877',
        institutionType: 'Sekolah',
        institutionName: 'SMK Test',
        programType: 'PKL',
        startDate: twoDaysAgo,
        endDate: today,
      });
      createdPlacementId = created!.placement_id;
      createdUserId = Number(created!.participant_user_id);

      // 0. Check-out before check-in must fail clearly
      await expect(updateParticipantTodayAttendance({
        staffUserId: staffId,
        participantUserId: createdUserId,
        attendanceMode: 'check_out',
        checkoutLocation: 'in_office',
      })).rejects.toMatchObject({ code: 'CHECKIN_REQUIRED_FOR_CHECKOUT' });

      // 1. Set Hadir check-in only -> Belum Presensi Pulang until check-out
      const hadirResult = await updateParticipantTodayAttendance({
        staffUserId: staffId,
        participantUserId: createdUserId,
        status: 'hadir',
      });
      expect(hadirResult.status).toBe('hadir');

      let stats = await StaffDashboardModel.getStats(staffId);
      let row = stats.todayParticipants.find((item) => item.participant_user_id === String(createdUserId));
      expect(row?.status).toBe('Belum Presensi Pulang');
      expect(row?.is_late).toBe(false);
      expect(row?.late_minutes).toBe(0);

      // 2. Set Hadir (Telat) with required lateMinutes & reason -> Belum Presensi Pulang with late trail
      const lateResult = await updateParticipantTodayAttendance({
        staffUserId: staffId,
        participantUserId: createdUserId,
        status: 'hadir_telat',
        lateMinutes: 12,
        reason: 'Ban bocor di jalan',
      });
      expect(lateResult.status).toBe('hadir_telat');

      stats = await StaffDashboardModel.getStats(staffId);
      row = stats.todayParticipants.find((item) => item.participant_user_id === String(createdUserId));
      expect(row?.status).toBe('Belum Presensi Pulang');
      expect(row?.is_late).toBe(true);
      expect(row?.late_minutes).toBe(12);
      expect(row?.late_reason).toBe('Ban bocor di jalan');

      const pendingCheckoutCalendar = await StaffAttendanceCalendarModel.getParticipantMonthRecap(createdUserId, currentMonth);
      const pendingCheckoutDay = pendingCheckoutCalendar?.days.find((day) => day.date === today);
      expect(pendingCheckoutDay?.status).toBe('Belum Presensi Pulang');
      expect(pendingCheckoutDay?.check_in_at).not.toBeNull();
      expect(pendingCheckoutDay?.late_reason).toBe('Ban bocor di jalan');

      // 2b. Update Presensi Pulang (Di Luar Kantor & Di Kantor) -> completes day as Hadir / Hadir (Telat)
      const outsideCheckoutResult = await updateParticipantTodayAttendance({
        staffUserId: staffId,
        participantUserId: createdUserId,
        attendanceMode: 'check_out',
        checkoutLocation: 'outside_office',
      });
      expect(outsideCheckoutResult.status).toBe('completed');
      expect(outsideCheckoutResult.checkout_location).toBe('outside_office');

      stats = await StaffDashboardModel.getStats(staffId);
      row = stats.todayParticipants.find((item) => item.participant_user_id === String(createdUserId));
      expect(row?.status).toBe('Hadir (Telat)');
      expect(row?.check_out_at).not.toBeNull();
      expect(row?.checkout_outside_radius).toBe(true);

      const completedCalendar = await StaffAttendanceCalendarModel.getParticipantMonthRecap(createdUserId, currentMonth);
      expect(completedCalendar?.days.find((day) => day.date === today)?.status).toBe('Hadir');

      const inOfficeCheckoutResult = await updateParticipantTodayAttendance({
        staffUserId: staffId,
        participantUserId: createdUserId,
        attendanceMode: 'check_out',
        checkoutLocation: 'in_office',
      });
      expect(inOfficeCheckoutResult.checkout_location).toBe('in_office');

      stats = await StaffDashboardModel.getStats(staffId);
      row = stats.todayParticipants.find((item) => item.participant_user_id === String(createdUserId));
      expect(row?.checkout_outside_radius).toBe(false);

      // 3. Set Izin
      const izinResult = await updateParticipantTodayAttendance({
        staffUserId: staffId,
        participantUserId: createdUserId,
        status: 'izin',
        leaveType: 'Sakit',
        reason: 'Demam tinggi',
      });
      expect(izinResult.status).toBe('izin');

      stats = await StaffDashboardModel.getStats(staffId);
      row = stats.todayParticipants.find((item) => item.participant_user_id === String(createdUserId));
      expect(row?.status).toBe('Izin');
      expect(row?.leave_type).toBe('Sakit');
      expect(row?.leave_reason).toBe('Demam tinggi');

      const izinCalendar = await StaffAttendanceCalendarModel.getParticipantMonthRecap(createdUserId, currentMonth);
      expect(izinCalendar?.days.find((day) => day.date === today)?.status).toBe('Izin');

      // 4. Set Tidak Hadir
      const absentResult = await updateParticipantTodayAttendance({
        staffUserId: staffId,
        participantUserId: createdUserId,
        status: 'tidak_hadir',
        reason: 'Alpa tanpa keterangan',
      });
      expect(absentResult.status).toBe('tidak_hadir');

      stats = await StaffDashboardModel.getStats(staffId);
      row = stats.todayParticipants.find((item) => item.participant_user_id === String(createdUserId));
      expect(row?.status).toBe('Tidak Hadir');

      const absentCalendar = await StaffAttendanceCalendarModel.getParticipantMonthRecap(createdUserId, currentMonth);
      expect(absentCalendar?.days.find((day) => day.date === today)?.status).toBe('Tidak Hadir');

      // 5. Manage past date (H-2) full check-in + check-out & reject future date
      const pastIn = await updateParticipantTodayAttendance({
        staffUserId: staffId,
        participantUserId: createdUserId,
        workDate: twoDaysAgo,
        attendanceMode: 'check_in',
        status: 'hadir',
      });
      expect(pastIn.work_date).toBe(twoDaysAgo);

      const pastOut = await updateParticipantTodayAttendance({
        staffUserId: staffId,
        participantUserId: createdUserId,
        workDate: twoDaysAgo,
        attendanceMode: 'check_out',
        checkoutLocation: 'in_office',
      });
      expect(pastOut.status).toBe('completed');

      const pastStats = await StaffDashboardModel.getStats(staffId, twoDaysAgo);
      const pastRow = pastStats.todayParticipants.find((item) => item.participant_user_id === String(createdUserId));
      expect(pastRow?.status).toBe('Hadir');
      expect(pastRow?.check_in_by_staff).toBe(true);
      expect(pastRow?.check_out_by_staff).toBe(true);

      await expect(updateParticipantTodayAttendance({
        staffUserId: staffId,
        participantUserId: createdUserId,
        workDate: tomorrow,
        attendanceMode: 'check_in',
        status: 'hadir',
      })).rejects.toMatchObject({ code: 'FUTURE_DATE_NOT_ALLOWED' });
    } finally {
      if (createdUserId) {
        const leaveRows = await db.select({ id: absenceRequests.id }).from(absenceRequests).where(eq(absenceRequests.participantUserId, createdUserId));
        const leaveIds = leaveRows.map((item) => item.id);
        if (leaveIds.length > 0) {
          await db.delete(absenceDecisions).where(inArray(absenceDecisions.absenseRequestId, leaveIds));
          await db.delete(absenceRequests).where(inArray(absenceRequests.id, leaveIds));
        }
        const sessionRows = await db.select({ id: workSessions.id }).from(workSessions).where(eq(workSessions.participantUserId, createdUserId));
        const sessionIds = sessionRows.map((item) => item.id);
        let recordIdsAsText: string[] = [];
        if (sessionIds.length > 0) {
          const recordRows = await db.select({ id: attendanceRecords.id }).from(attendanceRecords).where(inArray(attendanceRecords.workSessionId, sessionIds));
          const recordIds = recordRows.map((item) => item.id);
          recordIdsAsText = recordIds.map((id) => String(id));
          if (recordIds.length > 0) {
            await db.delete(attendance).where(inArray(attendance.attendanceRecordId, recordIds));
            await db.delete(attendanceRecords).where(inArray(attendanceRecords.id, recordIds));
          }
          await db.delete(workSessions).where(inArray(workSessions.id, sessionIds));
        }
        if (recordIdsAsText.length > 0) {
          await db.delete(auditEvents).where(and(eq(auditEvents.entityType, 'attendance_record'), inArray(auditEvents.entityId, recordIdsAsText)));
        }
        await db.delete(auditEvents).where(and(eq(auditEvents.entityType, 'participant_account'), eq(auditEvents.entityId, String(createdUserId))));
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

afterAll(async () => { await pool.end(); });
