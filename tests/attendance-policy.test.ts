import crypto from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { and, eq, isNull } from 'drizzle-orm';
import { pool } from '../config/database.js';
import { db } from '../db/client.js';
import {
  attendanceRecordsInSigmaPresensi as attendanceRecords,
  shiftsInSigmaPresensi as shifts,
  usersInSigmaPresensi as users,
  verificationInSigmaPresensi as verification,
  workSessionsInSigmaPresensi as workSessions,
} from '../db/schema/schema.js';
import {
  buildShiftPolicySnapshot,
  calculateDistanceMeters,
  evaluateCheckInLateness,
  evaluateCheckInWindow,
  evaluateCheckOutWindow,
  evaluateVerificationLocation,
  validateLateCheckInReason,
} from '../services/AttendancePolicy.service.js';
import { StaffScheduleModel } from '../models/StaffScheduleModel.js';

describe('Attendance late check-in & check-out outside radius policy', () => {
  it('flags lateness only after startShift + lateToleranceMinutes (default 5 minutes)', () => {
    const onTime = evaluateCheckInLateness({
      checkInAt: '2026-11-28T08:04:59+07:00',
      workDate: '2026-11-28',
      startShift: '08:00:00',
    });
    expect(onTime).toMatchObject({ isLate: false, lateMinutes: 0 });

    const exactToleranceBoundary = evaluateCheckInLateness({
      checkInAt: '2026-11-28T08:05:00+07:00',
      workDate: '2026-11-28',
      startShift: '08:00:00',
      lateToleranceMinutes: 5,
    });
    expect(exactToleranceBoundary).toMatchObject({ isLate: false, lateMinutes: 0 });

    const lateByDefaultFive = evaluateCheckInLateness({
      checkInAt: '2026-11-28T08:06:25+07:00',
      workDate: '2026-11-28',
      startShift: '08:00:00',
      lateToleranceMinutes: 5,
    });
    expect(lateByDefaultFive).toMatchObject({ isLate: true, lateMinutes: 6, lateSeconds: 385 });

    const customTolerance = evaluateCheckInLateness({
      checkInAt: '2026-11-28T08:09:00+07:00',
      workDate: '2026-11-28',
      startShift: '08:00:00',
      lateToleranceMinutes: 10,
    });
    expect(customTolerance).toMatchObject({ isLate: false, lateMinutes: 0 });
  });

  it('requires non-empty late_reason when participant is late', () => {
    expect(validateLateCheckInReason(true, '')).toMatchObject({ valid: false, code: 'LATE_REASON_REQUIRED' });
    expect(validateLateCheckInReason(true, '   ')).toMatchObject({ valid: false, code: 'LATE_REASON_REQUIRED' });
    expect(validateLateCheckInReason(true, 'Ban bocor di jalan')).toEqual({
      valid: true,
      normalizedReason: 'Ban bocor di jalan',
    });
    expect(validateLateCheckInReason(false, '')).toEqual({ valid: true, normalizedReason: null });
  });

  it('blocks check_in before checkInOpenTime, allows until exact endShift WIB, and closes after endShift', () => {
    expect(evaluateCheckInWindow({
      checkInAt: '2026-12-07T06:59:59+07:00',
      workDate: '2026-12-07',
      checkInOpenTime: '07:00:00',
      startShift: '08:00:00',
      endShift: '17:00:00',
    })).toMatchObject({ allowed: false, code: 'CHECKIN_WINDOW_NOT_OPEN', openTimeLabel: '07:00' });

    expect(evaluateCheckInWindow({
      checkInAt: '2026-12-07T07:00:00+07:00',
      workDate: '2026-12-07',
      checkInOpenTime: '07:00:00',
      startShift: '08:00:00',
      endShift: '17:00:00',
    })).toEqual({ allowed: true, openTimeLabel: '07:00', closeTimeLabel: '17:00' });

    expect(evaluateCheckInWindow({
      checkInAt: '2026-12-07T13:30:00+07:00',
      workDate: '2026-12-07',
      checkInOpenTime: '07:00:00',
      startShift: '08:00:00',
      endShift: '17:00:00',
    })).toEqual({ allowed: true, openTimeLabel: '07:00', closeTimeLabel: '17:00' });

    expect(evaluateCheckInWindow({
      checkInAt: '2026-12-07T17:00:00+07:00',
      workDate: '2026-12-07',
      checkInOpenTime: '07:00:00',
      startShift: '08:00:00',
      endShift: '17:00:00',
    })).toEqual({ allowed: true, openTimeLabel: '07:00', closeTimeLabel: '17:00' });

    expect(evaluateCheckInWindow({
      checkInAt: '2026-12-07T17:00:01+07:00',
      workDate: '2026-12-07',
      checkInOpenTime: '07:00:00',
      startShift: '08:00:00',
      endShift: '17:00:00',
    })).toMatchObject({ allowed: false, code: 'CHECKIN_WINDOW_CLOSED', closeTimeLabel: '17:00' });

    expect(evaluateCheckInWindow({
      checkInAt: '2026-12-07T07:59:59+07:00',
      workDate: '2026-12-07',
      checkInOpenTime: null,
      startShift: '08:00:00',
    })).toMatchObject({ allowed: false, code: 'CHECKIN_WINDOW_NOT_OPEN', openTimeLabel: '08:00' });
  });

  it('blocks check_out before endShift and allows from exact endShift WIB onward', () => {
    expect(evaluateCheckOutWindow({
      checkOutAt: '2026-12-07T16:59:59+07:00',
      workDate: '2026-12-07',
      endShift: '17:00:00',
    })).toMatchObject({ allowed: false, code: 'CHECKOUT_NOT_STARTED', endTimeLabel: '17:00' });

    expect(evaluateCheckOutWindow({
      checkOutAt: '2026-12-07T17:00:00+07:00',
      workDate: '2026-12-07',
      endShift: '17:00:00',
    })).toEqual({ allowed: true, endTimeLabel: '17:00' });
  });

  it('enforces office radius strictly on check_in while permitting outside check_out when enabled on shift', () => {
    const insideDistance = calculateDistanceMeters(
      { latitude: -6.2, longitude: 106.8166667 },
      { latitude: -6.2002, longitude: 106.8166667 },
    );
    expect(insideDistance).toBeLessThan(100);

    expect(evaluateVerificationLocation({
      action: 'check_in',
      distanceMeters: 150,
      radiusMeters: 100,
    })).toMatchObject({
      allowed: false,
      withinRadius: false,
      locationPolicy: 'strict_radius',
      code: 'OUTSIDE_OFFICE_RADIUS',
    });

    expect(evaluateVerificationLocation({
      action: 'check_in',
      distanceMeters: null,
      radiusMeters: 100,
    })).toMatchObject({
      allowed: false,
      code: 'LOCATION_COORDINATES_REQUIRED',
    });

    expect(evaluateVerificationLocation({
      action: 'check_out',
      distanceMeters: 2500,
      radiusMeters: 100,
      allowCheckoutOutsideRadius: true,
    })).toMatchObject({
      allowed: true,
      withinRadius: false,
      locationPolicy: 'outside_allowed',
      checkoutOutsideRadius: true,
      code: 'CHECKOUT_OUTSIDE_OFFICE_ALLOWED',
    });

    expect(evaluateVerificationLocation({
      action: 'check_out',
      distanceMeters: 2500,
      radiusMeters: 100,
      allowCheckoutOutsideRadius: false,
    })).toMatchObject({
      allowed: false,
      withinRadius: false,
      locationPolicy: 'strict_radius',
      code: 'OUTSIDE_OFFICE_RADIUS',
    });
  });

  it('enforces DB constraint for late_reason and persists verification checkout location policy', async () => {
    const participantRow = await db.select({ id: users.id }).from(users).where(and(eq(users.role, 'peserta'), isNull(users.deletedAt))).limit(1);
    const activeShift = await StaffScheduleModel.findActiveShift();
    const fallbackShift = activeShift
      ? { id: Number(activeShift.shift_id), locationId: Number(activeShift.location_id), snapshot: buildShiftPolicySnapshot(activeShift) }
      : await db.select({ id: shifts.id, locationId: shifts.locationId }).from(shifts).limit(1).then((rows) => (
        rows[0] ? { id: rows[0].id, locationId: rows[0].locationId, snapshot: { source: 'shifts' } } : null
      ));
    if (!participantRow[0] || !fallbackShift) return;

    const participantId = participantRow[0].id;
    let createdSessionId: number | null = null;
    let createdVerificationId: number | null = null;
    let createdRecordId: number | null = null;

    try {
      const [session] = await db
        .insert(workSessions)
        .values({
          shiftId: fallbackShift.id,
          participantUserId: participantId,
          policySnapshot: fallbackShift.snapshot,
          locationId: fallbackShift.locationId,
          workDate: '2099-01-15',
          startAtUtc: '2099-01-15T01:00:00Z',
          endAtUtc: '2099-01-15T10:00:00Z',
          timezone: 'Asia/Jakarta',
          status: 'in_progress',
        })
        .returning({ id: workSessions.id });
      createdSessionId = session.id;

      await expect(
        db.insert(attendanceRecords).values({
          workSessionId: createdSessionId,
          status: 'in_progress',
          isLate: true,
          lateMinutes: 7,
          lateReason: '   ',
        }),
      ).rejects.toThrow();

      const [record] = await db
        .insert(attendanceRecords)
        .values({
          workSessionId: createdSessionId,
          status: 'completed',
          isLate: true,
          lateMinutes: 7,
          lateReason: 'Kendala transportasi umum',
          checkoutOutsideRadius: true,
        })
        .returning({ id: attendanceRecords.id, isLate: attendanceRecords.isLate, checkoutOutsideRadius: attendanceRecords.checkoutOutsideRadius });
      createdRecordId = record.id;
      expect(record.isLate).toBe(true);
      expect(record.checkoutOutsideRadius).toBe(true);

      const [verif] = await db
        .insert(verification)
        .values({
          tokenHash: crypto.createHash('sha256').update(`checkout-policy-test-${Date.now()}`).digest('hex'),
          userId: participantId,
          workSessionId: createdSessionId,
          action: 'check_out',
          status: 'consumed',
          expiresAt: '2099-01-16T00:00:00Z',
          distanceMeters: '3200.50',
          withinRadius: false,
          locationPolicy: 'outside_allowed',
        })
        .returning({ id: verification.id, withinRadius: verification.withinRadius, locationPolicy: verification.locationPolicy });
      createdVerificationId = verif.id;
      expect(verif.withinRadius).toBe(false);
      expect(verif.locationPolicy).toBe('outside_allowed');
    } finally {
      if (createdVerificationId) {
        await db.delete(verification).where(eq(verification.id, createdVerificationId));
      }
      if (createdRecordId) {
        await db.delete(attendanceRecords).where(eq(attendanceRecords.id, createdRecordId));
      }
      if (createdSessionId) {
        await db.delete(workSessions).where(eq(workSessions.id, createdSessionId));
      }
    }
  });
});

afterAll(async () => {
  await pool.end();
});
