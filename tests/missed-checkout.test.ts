import { afterAll, describe, expect, it } from 'vitest';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { pool } from '../config/database.js';
import { db } from '../db/client.js';
import {
  absenseRequestInSigmaPresensi as absenceRequests,
  attendanceInSigmaPresensi as attendance,
  attendancePhotosInSigmaPresensi as attendancePhotos,
  attendanceRecordsInSigmaPresensi as attendanceRecords,
  auditEventsInSigmaPresensi as auditEvents,
  locationInSigmaPresensi as locations,
  pesertaInSigmaPresensi as peserta,
  placementsInSigmaPresensi as placements,
  shiftsInSigmaPresensi as shifts,
  usersInSigmaPresensi as users,
  verificationInSigmaPresensi as verification,
  workSessionsInSigmaPresensi as workSessions,
} from '../db/schema/schema.js';
import { deletePrivatePhoto } from '../adapters/privatePhotoStorage.js';
import { LocationModel } from '../models/LocationModel.js';
import { PesertaPortalModel } from '../models/PesertaPortalModel.js';
import { StaffScheduleModel } from '../models/StaffScheduleModel.js';
import { evaluateLateCheckoutEligibility, shiftIsoDate } from '../services/AttendancePolicy.service.js';
import { jakartaToday } from '../services/accountCredentials.js';
import { submitParticipantAttendance } from '../services/PesertaAttendance.service.js';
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

function createSampleJpegDataUrl(): string {
  const bytes = Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]),
    Buffer.alloc(300, 0x00),
    Buffer.from([0xff, 0xd9]),
  ]);
  return `data:image/jpeg;base64,${bytes.toString('base64')}`;
}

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

      // 3. Rejects missing photoDataUrl and rejects H-2 window via controller/service
      ctrlStatus = 200;
      ctrlPayload = null;
      await pesertaMissedCheckoutSubmitController(
        { session: { userId: String(createdUserId) }, body: { workDate: yesterday } } as never,
        {
          status(code: number) { ctrlStatus = code; return this; },
          json(body: unknown) { ctrlPayload = body; return this; },
        } as never,
        () => {},
      );
      expect(ctrlStatus).toBe(400);
      expect(ctrlPayload).toMatchObject({ code: 'PHOTO_REQUIRED' });

      const samplePhoto = createSampleJpegDataUrl();
      ctrlStatus = 200;
      ctrlPayload = null;
      await pesertaMissedCheckoutSubmitController(
        { session: { userId: String(createdUserId) }, body: { workDate: twoDaysAgo, photoDataUrl: samplePhoto } } as never,
        {
          status(code: number) { ctrlStatus = code; return this; },
          json(body: unknown) { ctrlPayload = body; return this; },
        } as never,
        () => {},
      );
      expect(ctrlStatus).toBe(400);
      expect(ctrlPayload).toMatchObject({ code: 'H_PLUS_1_WINDOW_EXPIRED' });

      await expect(submitParticipantMissedCheckout({
        participantUserId: createdUserId,
        workDate: yesterday,
        authorityScope: 'peserta',
      })).rejects.toMatchObject({ code: 'PHOTO_REQUIRED' });

      // 4. Succeeds for yesterday (H+1 recovery) with mandatory camera photo
      const submitted = await submitParticipantMissedCheckout({
        participantUserId: createdUserId,
        workDate: yesterday,
        photoDataUrl: samplePhoto,
        checkoutOutsideRadiusOverride: false,
      });
      expect(submitted?.status).toBe('completed');
      expect(submitted?.work_date).toBe(yesterday);
      expect(submitted?.photo_id).toBeTruthy();

      // Candidate is now null & duplicate submit is rejected
      await expect(getParticipantEligibleMissedCheckout(createdUserId)).resolves.toBeNull();
      await expect(submitParticipantMissedCheckout({
        participantUserId: createdUserId,
        workDate: yesterday,
        photoDataUrl: samplePhoto,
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
      if (createdUserId) {
        const photos = await db
          .select({ privateStorageKey: attendancePhotos.privateStorageKey })
          .from(attendancePhotos)
          .where(eq(attendancePhotos.userId, createdUserId));
        for (const p of photos) await deletePrivatePhoto(p.privateStorageKey);
      }
      if (createdRecordIds.length > 0) {
        await db.delete(attendance).where(inArray(attendance.attendanceRecordId, createdRecordIds));
        await db.delete(auditEvents).where(and(
          eq(auditEvents.entityType, 'attendance_record'),
          inArray(auditEvents.entityId, createdRecordIds.map(String)),
        ));
      }
      if (createdUserId) {
        await db.delete(attendancePhotos).where(eq(attendancePhotos.userId, createdUserId));
        await db.delete(verification).where(eq(verification.userId, createdUserId));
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

  it('keeps checkout recovery available within <= H+1 even when SSOT shift & location change or old location is deleted', async () => {
    const initialShift = await StaffScheduleModel.findActiveShift();
    const staffRow = await pool.query<{ id: string }>(
      "SELECT id::text AS id FROM sigma_presensi.users WHERE role = 'staff_presensi' AND deleted_at IS NULL ORDER BY id LIMIT 1",
    );
    if (!staffRow.rows[0]) return;

    const staffId = staffRow.rows[0].id;
    const today = jakartaToday();
    const yesterday = shiftIsoDate(today, -1);
    const startDate = shiftIsoDate(today, -2);

    let createdPlacementId: string | null = null;
    let createdUserId: number | null = null;
    let oldLocationId: string | null = null;
    let newLocationId: string | null = null;
    let oldShiftId: string | null = null;
    let newShiftId: string | null = null;

    try {
      const oldLoc = await LocationModel.create({
        alamat: 'Lokasi Lama SSOT Test',
        latitude: -6.2,
        longitude: 106.8,
        radiusMeters: 50,
        status: 'Aktif',
        createdBy: staffId,
      });
      oldLocationId = oldLoc.id;
      oldShiftId = await StaffScheduleModel.create({
        name: 'Shift Lama Expired',
        days: ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'],
        startTime: '00:00',
        endTime: '00:01',
        allowCheckoutOutsideRadius: false,
        locationId: Number(oldLoc.id),
        status: 'Aktif',
        staffUserId: staffId,
      });

      const created = await createStaffParticipant(staffId, {
        name: 'SSOT Recovery Test',
        email: `ssot.recovery.${Date.now()}@example.com`,
        phone: '+6281277788800',
        institutionType: 'Sekolah',
        institutionName: 'SMK Recovery Test',
        programType: 'PKL',
        startDate,
        endDate: today,
      });
      createdPlacementId = created!.placement_id;
      createdUserId = Number(created!.participant_user_id);

      // Yesterday session under old shift/location (checked in, no check-out)
      const [ySession] = await db
        .insert(workSessions)
        .values({
          shiftId: Number(oldShiftId),
          participantUserId: createdUserId,
          policySnapshot: { source: 'shifts', shift_id: oldShiftId },
          locationId: Number(oldLoc.id),
          workDate: yesterday,
          startAtUtc: `${yesterday}T01:00:00Z`,
          endAtUtc: `${yesterday}T02:00:00Z`,
          timezone: 'Asia/Jakarta',
          status: 'cancelled',
        })
        .returning({ id: workSessions.id });
      await db.insert(attendanceRecords).values({
        workSessionId: ySession!.id,
        status: 'absent',
        effectiveCheckInAt: `${yesterday}T01:05:00Z`,
      });

      // Today session (day H) expired after shift end with check-in recorded (like naufal case)
      const [todaySession] = await db
        .insert(workSessions)
        .values({
          shiftId: Number(oldShiftId),
          participantUserId: createdUserId,
          policySnapshot: { source: 'shifts', shift_id: oldShiftId },
          locationId: Number(oldLoc.id),
          workDate: today,
          startAtUtc: `${today}T00:00:00+07:00`,
          endAtUtc: `${today}T00:01:00+07:00`,
          timezone: 'Asia/Jakarta',
          status: 'cancelled',
        })
        .returning({ id: workSessions.id });
      await db.insert(attendanceRecords).values({
        workSessionId: todaySession!.id,
        status: 'absent',
        effectiveCheckInAt: `${today}T00:05:00+07:00`,
      });

      // Switch SSOT to a new location & new shift, and soft-delete old shift/location!
      const newLoc = await LocationModel.create({
        alamat: 'Lokasi Baru SSOT Test',
        latitude: -6.15,
        longitude: 107.29,
        radiusMeters: 150,
        status: 'Aktif',
        createdBy: staffId,
      });
      newLocationId = newLoc.id;
      newShiftId = await StaffScheduleModel.create({
        name: 'Shift Baru SSOT',
        days: ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'],
        startTime: '00:00',
        endTime: '00:02',
        allowCheckoutOutsideRadius: false,
        locationId: Number(newLoc.id),
        status: 'Aktif',
        staffUserId: staffId,
      });
      await StaffScheduleModel.remove(oldShiftId!, staffId);
      await LocationModel.remove(oldLocationId);

      // 1. H+1 candidate stays available and reflects NEW SSOT location/policy
      const candidate = await getParticipantEligibleMissedCheckout(createdUserId);
      expect(candidate).not.toBeNull();
      expect(candidate?.location.id).toBe(newLoc.id);
      expect(candidate?.location.alamat).toBe('Lokasi Baru SSOT Test');

      // Submitting H+1 using NEW SSOT coordinates + photo succeeds even when old location was deleted
      const samplePhoto = createSampleJpegDataUrl();
      const hPlusOneResult = await submitParticipantMissedCheckout({
        participantUserId: createdUserId,
        workDate: yesterday,
        photoDataUrl: samplePhoto,
        latitude: -6.15,
        longitude: 107.29,
        accuracyMeters: 12,
      });
      expect(hPlusOneResult?.status).toBe('completed');
      expect(hPlusOneResult?.photo_id).toBeTruthy();

      // 2. Day H with check-in & absent record shows Belum Presensi Pulang & allows regular check_out even if SSOT has no open schedule today
      const todayState = await PesertaPortalModel.getTodayState(createdUserId);
      expect(todayState.status).toBe('Belum Presensi Pulang');

      const checkOutRes = await submitParticipantAttendance({
        participantUserId: createdUserId,
        action: 'check_out',
        photoDataUrl: samplePhoto,
        latitude: -6.15,
        longitude: 107.29,
        accuracyMeters: 10,
      });
      expect(checkOutRes.status).toBe('completed');
    } finally {
      if (createdUserId) {
        const photos = await db
          .select({ privateStorageKey: attendancePhotos.privateStorageKey })
          .from(attendancePhotos)
          .where(eq(attendancePhotos.userId, createdUserId));
        for (const p of photos) await deletePrivatePhoto(p.privateStorageKey);

        const sessions = await db.select({ id: workSessions.id }).from(workSessions).where(eq(workSessions.participantUserId, createdUserId));
        const sIds = sessions.map((s) => s.id);
        if (sIds.length > 0) {
          const recs = await db.select({ id: attendanceRecords.id }).from(attendanceRecords).where(inArray(attendanceRecords.workSessionId, sIds));
          const rIds = recs.map((r) => r.id);
          if (rIds.length > 0) {
            await db.delete(attendance).where(inArray(attendance.attendanceRecordId, rIds));
            await db.delete(auditEvents).where(and(eq(auditEvents.entityType, 'attendance_record'), inArray(auditEvents.entityId, rIds.map(String))));
          }
          await db.delete(attendancePhotos).where(eq(attendancePhotos.userId, createdUserId));
          await db.delete(verification).where(eq(verification.userId, createdUserId));
          await db.delete(attendanceRecords).where(inArray(attendanceRecords.workSessionId, sIds));
          await db.delete(workSessions).where(inArray(workSessions.id, sIds));
        }
        await db.delete(auditEvents).where(eq(auditEvents.actorUserId, createdUserId));
      }
      if (createdPlacementId) await db.delete(placements).where(eq(placements.id, BigInt(createdPlacementId)));
      if (createdUserId) {
        await db.delete(peserta).where(eq(peserta.userId, createdUserId));
        await db.delete(users).where(eq(users.id, createdUserId));
      }
      if (newShiftId) await db.delete(shifts).where(eq(shifts.id, Number(newShiftId)));
      if (oldShiftId) await db.delete(shifts).where(eq(shifts.id, Number(oldShiftId)));
      if (newLocationId) await db.delete(locations).where(eq(locations.id, Number(newLocationId)));
      if (oldLocationId) await db.delete(locations).where(eq(locations.id, Number(oldLocationId)));
      if (initialShift) {
        await db.update(shifts).set({ status: 'Aktif' }).where(eq(shifts.id, Number(initialShift.shift_id)));
      }
    }
  });
});

afterAll(async () => {
  await pool.end();
});
