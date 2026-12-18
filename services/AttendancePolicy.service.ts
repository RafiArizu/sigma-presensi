import type { ActiveShiftInfo } from '../models/StaffScheduleModel.js';

export type AttendanceAction = 'check_in' | 'check_out';
export type VerificationLocationPolicy = 'strict_radius' | 'outside_allowed';

export type CheckInLatenessResult = {
  isLate: boolean;
  lateMinutes: number;
  lateSeconds: number;
  deadlineAtIso: string;
};

export function resolveLateSeconds(
  lateSeconds?: number | null,
  lateMinutes?: number | null,
): number {
  const sec = Number(lateSeconds ?? 0);
  if (Number.isFinite(sec) && sec > 0) return Math.floor(sec);
  const min = Number(lateMinutes ?? 0);
  if (Number.isFinite(min) && min > 0) return Math.floor(min) * 60;
  return 0;
}

export function formatLateDurationSeconds(totalSeconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const seconds = safeSeconds % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export type VerificationLocationEvaluation = {
  allowed: boolean;
  withinRadius: boolean | null;
  locationPolicy: VerificationLocationPolicy;
  checkoutOutsideRadius: boolean;
  code: 'LOCATION_VALID' | 'OUTSIDE_OFFICE_RADIUS' | 'LOCATION_COORDINATES_REQUIRED' | 'CHECKOUT_OUTSIDE_OFFICE_ALLOWED';
  message: string;
};

export type LateCheckoutEligibilityResult = {
  eligible: boolean;
  code:
    | 'ELIGIBLE_H_PLUS_1'
    | 'ALREADY_CHECKED_OUT'
    | 'CHECKIN_REQUIRED'
    | 'NOT_H_PLUS_1'
    | 'H_PLUS_1_WINDOW_EXPIRED';
  message: string;
};

export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return utc.toISOString().slice(0, 10);
}

/**
 * Allows missed checkout recovery strictly on H+1 when check-in was recorded
 * on workDate (H) and check-out has not been completed yet.
 */
export function evaluateLateCheckoutEligibility(input: {
  workDate: string;
  today: string;
  hasCheckIn: boolean;
  hasCheckOut: boolean;
  recordStatus: string | null;
}): LateCheckoutEligibilityResult {
  if (input.hasCheckOut || input.recordStatus === 'completed') {
    return {
      eligible: false,
      code: 'ALREADY_CHECKED_OUT',
      message: 'Presensi pulang untuk tanggal tersebut sudah tercatat.',
    };
  }
  if (!input.hasCheckIn) {
    return {
      eligible: false,
      code: 'CHECKIN_REQUIRED',
      message: 'Presensi pulang tertinggal tidak dapat dilakukan karena belum ada presensi masuk.',
    };
  }
  const hPlusOne = shiftIsoDate(input.workDate, 1);
  if (input.today < hPlusOne) {
    return {
      eligible: false,
      code: 'NOT_H_PLUS_1',
      message: 'Presensi pulang hari berjalan menggunakan alur pulang reguler, bukan susulan H+1.',
    };
  }
  if (input.today > hPlusOne) {
    return {
      eligible: false,
      code: 'H_PLUS_1_WINDOW_EXPIRED',
      message: 'Batas waktu presensi pulang tertinggal (H+1) sudah berakhir.',
    };
  }
  return {
    eligible: true,
    code: 'ELIGIBLE_H_PLUS_1',
    message: 'Peserta memenuhi syarat untuk melakukan presensi pulang tertinggal pada H+1.',
  };
}

const EARTH_RADIUS_METERS = 6_371_000;

export function calculateDistanceMeters(
  origin: { latitude: number; longitude: number },
  target: { latitude: number; longitude: number },
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(target.latitude - origin.latitude);
  const dLon = toRad(target.longitude - origin.longitude);
  const lat1 = toRad(origin.latitude);
  const lat2 = toRad(target.latitude);

  const haversine =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  const centralAngle = 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
  return Math.round(EARTH_RADIUS_METERS * centralAngle * 100) / 100;
}

export function evaluateCheckInLateness(input: {
  checkInAt: Date | string;
  workDate: string;
  startShift: string;
  lateToleranceMinutes?: number;
}): CheckInLatenessResult {
  const tolerance = Math.max(0, Math.trunc(input.lateToleranceMinutes ?? 5));
  const normalizedStart = input.startShift.length === 5 ? `${input.startShift}:00` : input.startShift.slice(0, 8);
  const shiftStart = new Date(`${input.workDate}T${normalizedStart}+07:00`);
  const deadlineMs = shiftStart.getTime() + tolerance * 60_000;
  const checkInDate = input.checkInAt instanceof Date ? input.checkInAt : new Date(input.checkInAt);
  const checkInMs = checkInDate.getTime();

  if (Number.isNaN(shiftStart.getTime()) || Number.isNaN(checkInMs)) {
    throw new Error('INVALID_CHECKIN_TIMESTAMP');
  }

  const isLate = checkInMs > deadlineMs;
  const elapsedMs = Math.max(0, checkInMs - shiftStart.getTime());
  const lateSeconds = isLate
    ? Math.max(1, Math.floor(elapsedMs / 1000))
    : 0;
  const lateMinutes = isLate
    ? Math.max(1, Math.floor(elapsedMs / 60_000))
    : 0;

  return {
    isLate,
    lateMinutes,
    lateSeconds,
    deadlineAtIso: new Date(deadlineMs).toISOString(),
  };
}

export function validateLateCheckInReason(
  isLate: boolean,
  reason?: string | null,
): { valid: true; normalizedReason: string | null } | { valid: false; code: 'LATE_REASON_REQUIRED'; message: string } {
  const normalized = typeof reason === 'string' ? reason.trim() : '';
  if (!isLate) {
    return { valid: true, normalizedReason: normalized || null };
  }
  if (!normalized) {
    return {
      valid: false,
      code: 'LATE_REASON_REQUIRED',
      message: 'Keterangan keterlambatan wajib diisi karena presensi masuk melewati batas toleransi.',
    };
  }
  return { valid: true, normalizedReason: normalized };
}

export function evaluateVerificationLocation(input: {
  action: AttendanceAction;
  distanceMeters: number | null;
  radiusMeters: number;
  allowCheckoutOutsideRadius?: boolean;
}): VerificationLocationEvaluation {
  const withinRadius = input.distanceMeters !== null ? input.distanceMeters <= input.radiusMeters : null;

  if (input.action === 'check_in') {
    if (withinRadius === null) {
      return {
        allowed: false,
        withinRadius: null,
        locationPolicy: 'strict_radius',
        checkoutOutsideRadius: false,
        code: 'LOCATION_COORDINATES_REQUIRED',
        message: 'Lokasi GPS wajib aktif di dalam radius kantor untuk presensi masuk.',
      };
    }
    if (!withinRadius) {
      return {
        allowed: false,
        withinRadius: false,
        locationPolicy: 'strict_radius',
        checkoutOutsideRadius: false,
        code: 'OUTSIDE_OFFICE_RADIUS',
        message: 'Presensi masuk hanya dapat dilakukan di dalam radius lokasi kantor.',
      };
    }
    return {
      allowed: true,
      withinRadius: true,
      locationPolicy: 'strict_radius',
      checkoutOutsideRadius: false,
      code: 'LOCATION_VALID',
      message: 'Lokasi presensi masuk valid di dalam radius kantor.',
    };
  }

  const allowOutside = input.allowCheckoutOutsideRadius ?? true;
  if (allowOutside) {
    const outsideOffice = withinRadius === false;
    return {
      allowed: true,
      withinRadius,
      locationPolicy: 'outside_allowed',
      checkoutOutsideRadius: outsideOffice,
      code: outsideOffice ? 'CHECKOUT_OUTSIDE_OFFICE_ALLOWED' : 'LOCATION_VALID',
      message: outsideOffice
        ? 'Presensi pulang dari luar area kantor diizinkan dan jarak tercatat.'
        : 'Lokasi presensi pulang valid.',
    };
  }

  if (withinRadius === null) {
    return {
      allowed: false,
      withinRadius: null,
      locationPolicy: 'strict_radius',
      checkoutOutsideRadius: false,
      code: 'LOCATION_COORDINATES_REQUIRED',
      message: 'Lokasi GPS wajib aktif di dalam radius kantor untuk presensi pulang.',
    };
  }
  if (!withinRadius) {
    return {
      allowed: false,
      withinRadius: false,
      locationPolicy: 'strict_radius',
      checkoutOutsideRadius: false,
      code: 'OUTSIDE_OFFICE_RADIUS',
      message: 'Presensi pulang wajib berada di dalam radius lokasi kantor.',
    };
  }

  return {
    allowed: true,
    withinRadius: true,
    locationPolicy: 'strict_radius',
    checkoutOutsideRadius: false,
    code: 'LOCATION_VALID',
    message: 'Lokasi presensi pulang valid di dalam radius kantor.',
  };
}

export type CheckInWindowResult =
  | { allowed: true; openTimeLabel: string; closeTimeLabel: string | null }
  | {
      allowed: false;
      code: 'CHECKIN_WINDOW_NOT_OPEN' | 'CHECKIN_WINDOW_CLOSED';
      openTimeLabel: string;
      closeTimeLabel: string | null;
      message: string;
    };

export function evaluateCheckInWindow(input: {
  checkInAt: Date | string;
  workDate: string;
  checkInOpenTime?: string | null;
  startShift: string;
  endShift?: string | null;
}): CheckInWindowResult {
  const rawOpen = input.checkInOpenTime && input.checkInOpenTime.trim().length >= 5
    ? input.checkInOpenTime.trim()
    : input.startShift;
  const normalizedOpen = rawOpen.length === 5 ? `${rawOpen}:00` : rawOpen.slice(0, 8);
  const openAt = new Date(`${input.workDate}T${normalizedOpen}+07:00`);
  const checkInDate = input.checkInAt instanceof Date ? input.checkInAt : new Date(input.checkInAt);
  const openTimeLabel = normalizedOpen.slice(0, 5);

  const rawEnd = input.endShift && input.endShift.trim().length >= 5 ? input.endShift.trim() : null;
  const normalizedEnd = rawEnd ? (rawEnd.length === 5 ? `${rawEnd}:00` : rawEnd.slice(0, 8)) : null;
  const closeAt = normalizedEnd ? new Date(`${input.workDate}T${normalizedEnd}+07:00`) : null;
  const closeTimeLabel = normalizedEnd ? normalizedEnd.slice(0, 5) : null;

  if (
    Number.isNaN(openAt.getTime())
    || Number.isNaN(checkInDate.getTime())
    || (closeAt !== null && Number.isNaN(closeAt.getTime()))
  ) {
    throw new Error('INVALID_CHECKIN_TIMESTAMP');
  }

  if (checkInDate.getTime() < openAt.getTime()) {
    return {
      allowed: false,
      code: 'CHECKIN_WINDOW_NOT_OPEN',
      openTimeLabel,
      closeTimeLabel,
      message: `Presensi masuk belum dibuka. Jadwal presensi masuk dibuka pukul ${openTimeLabel} WIB.`,
    };
  }

  if (closeAt !== null && closeTimeLabel !== null && checkInDate.getTime() > closeAt.getTime()) {
    return {
      allowed: false,
      code: 'CHECKIN_WINDOW_CLOSED',
      openTimeLabel,
      closeTimeLabel,
      message: `Presensi masuk sudah ditutup. Batas presensi masuk hingga pukul ${closeTimeLabel} WIB.`,
    };
  }

  return { allowed: true, openTimeLabel, closeTimeLabel };
}

export function evaluateCheckOutWindow(input: {
  checkOutAt: Date | string;
  workDate: string;
  endShift: string;
}): { allowed: true; endTimeLabel: string } | { allowed: false; code: 'CHECKOUT_NOT_STARTED'; endTimeLabel: string; message: string } {
  const normalizedEnd = input.endShift.length === 5 ? `${input.endShift}:00` : input.endShift.slice(0, 8);
  const shiftEnd = new Date(`${input.workDate}T${normalizedEnd}+07:00`);
  const checkOutDate = input.checkOutAt instanceof Date ? input.checkOutAt : new Date(input.checkOutAt);
  const endTimeLabel = normalizedEnd.slice(0, 5);

  if (Number.isNaN(shiftEnd.getTime()) || Number.isNaN(checkOutDate.getTime())) {
    throw new Error('INVALID_CHECKOUT_TIMESTAMP');
  }

  if (checkOutDate.getTime() < shiftEnd.getTime()) {
    return {
      allowed: false,
      code: 'CHECKOUT_NOT_STARTED',
      endTimeLabel,
      message: `Presensi pulang belum dimulai. Jadwal pulang dimulai pukul ${endTimeLabel} WIB.`,
    };
  }

  return { allowed: true, endTimeLabel };
}

export function buildShiftPolicySnapshot(shift: Pick<
  ActiveShiftInfo,
  'shift_id' | 'nama_shift' | 'check_in_open_time' | 'start_shift' | 'end_shift' | 'hari' | 'late_tolerance_minutes' | 'allow_checkout_outside_radius' | 'location_id' | 'radius_meters'
>) {
  return {
    source: 'shifts',
    shift_id: shift.shift_id,
    nama_shift: shift.nama_shift,
    check_in_open_time: shift.check_in_open_time,
    start_shift: shift.start_shift,
    end_shift: shift.end_shift,
    hari: shift.hari,
    late_tolerance_minutes: shift.late_tolerance_minutes,
    allow_checkout_outside_radius: shift.allow_checkout_outside_radius,
    location_id: shift.location_id,
    radius_meters: Number(shift.radius_meters),
  };
}
