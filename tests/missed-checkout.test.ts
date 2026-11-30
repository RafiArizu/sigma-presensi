import { afterAll, describe, expect, it } from 'vitest';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { pool } from '../config/database.js';
import { db } from '../db/client.js';
import {
  absenseRequestInSigmaPresensi as absenceRequests,
  attendanceRecordsInSigmaPresensi as attendanceRecords,
  auditEventsInSigmaPresensi as auditEvents,
  pesertaInSigmaPresensi as peserta,
  placementsInSigmaPresensi as placements,
  shiftsInSigmaPresensi as shifts,
  usersInSigmaPresensi as users,
  workSessionsInSigmaPresensi as workSessions,
} from '../db/schema/schema.js';
import { evaluateLateCheckoutEligibility, shiftIsoDate } from '../services/AttendancePolicy.service.js';
import { jakartaToday } from '../services/accountCredentials.js';
import { createStaffParticipant } from '../services/StaffParticipant.service.js';
import {
  getParticipantEligibleMissedCheckout,
  submitParticipantMissedCheckout,
} from '../services/MissedCheckout.service.js';
import { StaffAttendanceCalendarModel } from '../models/StaffAttendanceCalendarModel.js';
import {
  pesertaMissedCheckoutStatusController,
  pesertaMissedCheckoutSubmitController,
} from '../controllers/peserta/MissedCheckout.controller.js';

describe('H+1 missed check-out eligibility & recovery (Feature 3)', () => {
  it('allows missed check-out strictly on H+1 when checked in and not checked out', () => {
    expect(evaluateLateCheckoutEligibility({
      workDate: '2026-11-29',
      today: '2026-11-30',
      hasCheckIn: true,
      hasCheckOut: false,
      recordStatus: 'absent',
    })).toMatchObject({ eligible: true, code: 'ELIGIBLE_H_PLUS_1' });

    expect(evaluateLateCheckoutEligibility({
      workDate: '2026-11-29',
      today: '2026-11-30',
      hasCheckIn: true,
      hasCheckOut: false,
      recordStatus: 'in_progress',
    })).toMatchObject({ eligible: true, code: 'ELIGIBLE_H_PLUS_1' });

    // Same day (H): not H+1 recovery
    expect(evaluateLateCheckoutEligibility({
      workDate: '2026-11-30',
      today: '2026-11-30',
      hasCheckIn: true,
      hasCheckOut: false,
      recordStatus: 'in_progress',
    })).toMatchObject({ eligible: false, code: 'NOT_H_PLUS_1' });

    // H+2 or later: expired
    expect(evaluateLateCheckoutEligibility({
      workDate: '2026-11-28',
      today: '2026-11-30',
      hasCheckIn: true,
      hasCheckOut: false,
      recordStatus: 'absent',
    })).toMatchObject({ eligible: false, code: 'H_PLUS_1_WINDOW_EXPIRED' });

    // Missing check-in: rejected
    expect(evaluateLateCheckoutEligibility({
      workDate: '2026-11-29',
      today: '2026-11-30',
      hasCheckIn: false,
      hasCheckOut: false,
      recordStatus: 'absent',
    })).toMatchObject({ eligible: false, code: 'CHECKIN_REQUIRED' });

    // Already checked out: rejected
    expect(evaluateLateCheckoutEligibility({
      workDate: '2026-11-29',
      today: '2026-11-30',
      hasCheckIn: true,
      hasCheckOut: true,
      recordStatus: 'completed',
    })).toMatchObject({ eligible: false, code: 'ALREADY_CHECKED_OUT' });
  });

  it('recovers missed H+1 check-out in DB only for yesterday with check-in and flips day H to Hadir', async () => {
    const staffRow = await pool.query<{ id: string }>(
      "SELECT id::text AS id FROM sigma_presensi.users WHERE role = 'staff_presensi' AND deleted_at IS NULL ORDER BY id LIMIT 1",
    );
    const shiftRows = await db
      .select({ id: shifts.id, locationId: shifts.locationId })
      .from(shifts)
      .where(isNull(shifts.deletedAt))
      .limit(1);
    if (!staffRow.rows[0] || !shiftRows[0]) return;

    const staffId = staffRow.rows[0].id;
    const shift = shiftRows[0];
    const today = jakartaToday();
    const yesterday = shiftIsoDate(today, -1);
    const twoDaysAgo = shiftIsoDate(today, -2);
    const startDate = shiftIsoDate(today, -3);

    let createdPlacementId: string | null = null;
    let createdUserId: number | null = null;
    const createdSessionIds: number[] = [];
    const createdRecordIds: number[] = [];

    try {
      const created = await createStaffParticipant(staffId, {
        name: 'Missed Checkout H1 Test',
        email: `missed.h1.${Date.now()}@example.com`,
        phone: '+6281277788899',
        institutionType: 'Sekolah',
        institutionName: 'SMK H1 Test',
        programType: 'PKL',
        startDate,
        endDate: today,
      });
      createdPlacementId = created!.placement_id;
      createdUserId = Number(created!.participant_user_id);

      // Session on H-2 with check-in but no check-out (expired beyond H+1)
      const [oldSession] = await db
        .insert(workSessions)
        .values({
          shiftId: shift.id,
          participantUserId: createdUserId,
          policySnapshot: { source: 'test' },
          locationId: shift.locationId,
          workDate: twoDaysAgo,
          startAtUtc: `${twoDaysAgo}T01:00:00Z`,
          endAtUtc: `${twoDaysAgo}T10:00:00Z`,
          timezone: 'Asia/Jakarta',
          status: 'cancelled',
        })
        .returning({ id: workSessions.id });
      createdSessionIds.push(oldSession!.id);
      const [oldRecord] = await db
        .insert(attendanceRecords)
        .values({
          workSessionId: oldSession!.id,
          status: 'absent',
          effectiveCheckInAt: `${twoDaysAgo}T01:05:00Z`,
        })
        .returning({ id: attendanceRecords.id });
      createdRecordIds.push(oldRecord!.id);

      // Session on yesterday (H) closed as absent with check-in trail
      const [yesterdaySession] = await db
        .insert(workSessions)
        .values({
          shiftId: shift.id,
          participantUserId: createdUserId,
          policySnapshot: { source: 'test' },
          locationId: shift.locationId,
          workDate: yesterday,
          startAtUtc: `${yesterday}T01:00:00Z`,
          endAtUtc: `${yesterday}T10:00:00Z`,
          timezone: 'Asia/Jakarta',
          status: 'cancelled',
        })
        .returning({ id: workSessions.id });
      createdSessionIds.push(yesterdaySession!.id);
      const [yesterdayRecord] = await db
        .insert(attendanceRecords)
        .values({
          workSessionId: yesterdaySession!.id,
          status: 'absent',
          effectiveCheckInAt: `${yesterday}T01:12:00Z`,
          isLate: true,
          lateMinutes: 12,
          lateReason: 'Ban bocor',
        })
        .returning({ id: attendanceRecords.id });
      createdRecordIds.push(yesterdayRecord!.id);

      // 1. Eligible candidate exists for yesterday via service and controller
      const candidate = await getParticipantEligibleMissedCheckout(createdUserId);
      expect(candidate?.work_date).toBe(yesterday);
      expect(candidate?.late_minutes).toBe(12);

      let ctrlStatus = 200;
      let ctrlPayload: unknown = null;
      await pesertaMissedCheckoutStatusController(
        { session: { userId: String(createdUserId) } } as never,
        {
          status(code: number) { ctrlStatus = code; return this; },
          json(body: unknown) { ctrlPayload = body; return this; },
        } as never,
        () => {},
      );
      expect(ctrlStatus).toBe(200);
      expect((ctrlPayload as { missedCheckout?: { work_date?: string } }).missedCheckout?.work_date).toBe(yesterday);

      // 2. Calendar shows can_late_checkout=true ONLY for yesterday (H), false for H-2
      const recapBefore = await StaffAttendanceCalendarModel.getParticipantMonthRecap(createdUserId, yesterday.slice(0, 7));
      const yDayBefore = recapBefore?.days.find((d) => d.date === yesterday);
      expect(yDayBefore?.status).toBe('Tidak Hadir');
      expect(yDayBefore?.can_late_checkout).toBe(true);

      const oldMonthRecap = await StaffAttendanceCalendarModel.getParticipantMonthRecap(createdUserId, twoDaysAgo.slice(0, 7));
      const oldDay = oldMonthRecap?.days.find((d) => d.date === twoDaysAgo);
      expect(oldDay?.status).toBe('Tidak Hadir');
      expect(oldDay?.can_late_checkout).toBe(false);

      // 3. Rejects H-2 window via controller/service
      ctrlStatus = 200;
      ctrlPayload = null;
      await pesertaMissedCheckoutSubmitController(
        { session: { userId: String(createdUserId) }, body: { workDate: twoDaysAgo } } as never,
        {
          status(code: number) { ctrlStatus = code; return this; },
          json(body: unknown) { ctrlPayload = body; return this; },
        } as never,
        () => {},
      );
      expect(ctrlStatus).toBe(400);
      expect(ctrlPayload).toMatchObject({ code: 'H_PLUS_1_WINDOW_EXPIRED' });

      // 4. Succeeds for yesterday (H+1 recovery)
      const submitted = await submitParticipantMissedCheckout({
        participantUserId: createdUserId,
        workDate: yesterday,
        checkoutOutsideRadiusOverride: false,
      });
      expect(submitted?.status).toBe('completed');
      expect(submitted?.work_date).toBe(yesterday);

      // Candidate is now null & duplicate submit is rejected
      await expect(getParticipantEligibleMissedCheckout(createdUserId)).resolves.toBeNull();
      await expect(submitParticipantMissedCheckout({
        participantUserId: createdUserId,
        workDate: yesterday,
        checkoutOutsideRadiusOverride: false,
      })).rejects.toMatchObject({ code: 'ALREADY_CHECKED_OUT' });

      // Calendar yesterday flips to Hadir & preserves check-in/out + late trail
      const recapAfter = await StaffAttendanceCalendarModel.getParticipantMonthRecap(createdUserId, yesterday.slice(0, 7));
      const yDayAfter = recapAfter?.days.find((d) => d.date === yesterday);
      expect(yDayAfter?.status).toBe('Hadir');
      expect(yDayAfter?.can_late_checkout).toBe(false);
      expect(yDayAfter?.check_in_at).not.toBeNull();
      expect(yDayAfter?.check_out_at).not.toBeNull();
      expect(yDayAfter?.late_reason).toBe('Ban bocor');
    } finally {
      if (createdRecordIds.length > 0) {
        await db.delete(auditEvents).where(and(
          eq(auditEvents.entityType, 'attendance_record'),
          inArray(auditEvents.entityId, createdRecordIds.map(String)),
        ));
      }
      if (createdSessionIds.length > 0) {
        await db.delete(attendanceRecords).where(inArray(attendanceRecords.workSessionId, createdSessionIds));
        await db.delete(workSessions).where(inArray(workSessions.id, createdSessionIds));
      }
      if (createdUserId) {
        await db.delete(absenceRequests).where(eq(absenceRequests.participantUserId, createdUserId));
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
