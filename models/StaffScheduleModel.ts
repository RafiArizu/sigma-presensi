import { and, asc, desc, eq, isNull, ne, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { locationInSigmaPresensi as locations, shiftsInSigmaPresensi as shifts } from '../db/schema/schema.js';

export type ShiftStatus = 'Aktif' | 'Non Aktif';

export const ALLOWED_SHIFT_DAYS = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'] as const;
export type ShiftDay = (typeof ALLOWED_SHIFT_DAYS)[number];
export const DEFAULT_SHIFT_DAYS: ShiftDay[] = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

const JAKARTA_WEEKDAY_MAP: Record<string, string> = {
  Monday: 'Senin',
  Tuesday: 'Selasa',
  Wednesday: 'Rabu',
  Thursday: 'Kamis',
  Friday: 'Jumat',
  Saturday: 'Sabtu',
  Sunday: 'Minggu',
};

export interface StaffScheduleRow {
  shift_id: string;
  nama_shift: string;
  check_in_open_time: string;
  start_shift: string;
  end_shift: string;
  hari: ShiftDay[];
  late_tolerance_hours: number;
  late_tolerance_minute: number;
  late_tolerance_minutes: number;
  allow_checkout_outside_radius: boolean;
  shift_status: ShiftStatus;
  location_id: string;
  alamat: string;
  radius_meters: string;
}

export interface ActiveShiftInfo extends StaffScheduleRow {
  is_open_today: boolean;
  today_day: string;
}

export interface StaffLocationRow {
  id: string;
  alamat: string;
  latitude: string;
  longitude: string;
  radius_meters: string;
  status: ShiftStatus;
}

export interface StaffLocationMetrics {
  total: number;
  active: number;
  inactive: number;
}

export function computeDefaultCheckInOpenTime(startTime: string): string {
  const [hoursStr, minutesStr] = startTime.slice(0, 5).split(':');
  const hours = Number(hoursStr);
  const minutes = Number(minutesStr);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return '07:00';
  const totalMinutes = Math.max(0, hours * 60 + minutes - 60);
  const hh = String(Math.floor(totalMinutes / 60)).padStart(2, '0');
  const mm = String(totalMinutes % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function resolveLateToleranceParts(input: {
  lateToleranceHours?: number;
  lateToleranceMinute?: number;
  lateToleranceMinutes?: number;
}): {
  lateToleranceHours: number;
  lateToleranceMinute: number;
  lateToleranceMinutes: number;
} {
  const hasStructuredInput =
    input.lateToleranceHours !== undefined || input.lateToleranceMinute !== undefined;
  const rawTotal = hasStructuredInput
    ? (input.lateToleranceHours ?? 0) * 60 + (input.lateToleranceMinute ?? 0)
    : (input.lateToleranceMinutes ?? 5);
  const clampedTotal = Math.max(0, Math.min(180, Math.trunc(Number.isFinite(rawTotal) ? rawTotal : 5)));
  return {
    lateToleranceHours: Math.floor(clampedTotal / 60),
    lateToleranceMinute: clampedTotal % 60,
    lateToleranceMinutes: clampedTotal,
  };
}

export function normalizeShiftDays(days?: readonly string[] | null): ShiftDay[] {
  if (!days || days.length === 0) return [...DEFAULT_SHIFT_DAYS];
  const validSet = new Set(days);
  const ordered = ALLOWED_SHIFT_DAYS.filter((day) => validSet.has(day));
  return ordered.length ? ordered : [...DEFAULT_SHIFT_DAYS];
}

export function jakartaWeekdayName(dateString?: string): string {
  const target = dateString ? new Date(`${dateString}T12:00:00+07:00`) : new Date();
  const englishWeekday = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    timeZone: 'Asia/Jakarta',
  }).format(target);
  return JAKARTA_WEEKDAY_MAP[englishWeekday] ?? 'Senin';
}

export function isShiftOperatingOnDate(hari: readonly string[], dateString?: string): boolean {
  const weekday = jakartaWeekdayName(dateString);
  return hari.includes(weekday);
}

const scheduleSelection = {
  shift_id: shifts.id,
  nama_shift: shifts.namaShift,
  check_in_open_time: shifts.checkInOpenTime,
  start_shift: shifts.startShift,
  end_shift: shifts.endShift,
  hari: shifts.hari,
  late_tolerance_hours: shifts.lateToleranceHours,
  late_tolerance_minute: shifts.lateToleranceMinute,
  late_tolerance_minutes: shifts.lateToleranceMinutes,
  allow_checkout_outside_radius: shifts.allowCheckoutOutsideRadius,
  shift_status: shifts.status,
  location_id: shifts.locationId,
  alamat: locations.alamat,
  radius_meters: locations.radiusMeters,
};

const locationSelection = {
  id: locations.id,
  alamat: locations.alamat,
  latitude: locations.latitude,
  longitude: locations.longitude,
  radius_meters: locations.radiusMeters,
  status: locations.status,
};

const toScheduleRow = (row: {
  shift_id: number;
  nama_shift: string;
  check_in_open_time?: string | null;
  start_shift: string;
  end_shift: string;
  hari: string[];
  late_tolerance_hours?: number | null;
  late_tolerance_minute?: number | null;
  late_tolerance_minutes: number;
  allow_checkout_outside_radius: boolean;
  shift_status: string;
  location_id: number;
  alamat: string;
  radius_meters: string;
}): StaffScheduleRow => {
  const tolerance = resolveLateToleranceParts({
    lateToleranceHours: row.late_tolerance_hours ?? undefined,
    lateToleranceMinute: row.late_tolerance_minute ?? undefined,
    lateToleranceMinutes: Number(row.late_tolerance_minutes ?? 5),
  });
  return {
    shift_id: String(row.shift_id),
    nama_shift: row.nama_shift,
    check_in_open_time: row.check_in_open_time ?? computeDefaultCheckInOpenTime(row.start_shift),
    start_shift: row.start_shift,
    end_shift: row.end_shift,
    hari: normalizeShiftDays(row.hari),
    late_tolerance_hours: tolerance.lateToleranceHours,
    late_tolerance_minute: tolerance.lateToleranceMinute,
    late_tolerance_minutes: tolerance.lateToleranceMinutes,
    allow_checkout_outside_radius: Boolean(row.allow_checkout_outside_radius ?? true),
    shift_status: row.shift_status as ShiftStatus,
    location_id: String(row.location_id),
    alamat: row.alamat,
    radius_meters: row.radius_meters,
  };
};

const toLocationRow = (row: {
  id: number;
  alamat: string;
  latitude: string;
  longitude: string;
  radius_meters: string;
  status: string;
}): StaffLocationRow => ({
  id: String(row.id),
  alamat: row.alamat,
  latitude: row.latitude,
  longitude: row.longitude,
  radius_meters: row.radius_meters,
  status: row.status as ShiftStatus,
});

export const StaffScheduleModel = {
  async findActiveShift(): Promise<ActiveShiftInfo | null> {
    const rows = await db
      .select(scheduleSelection)
      .from(shifts)
      .innerJoin(locations, eq(locations.id, shifts.locationId))
      .where(and(
        isNull(shifts.deletedAt),
        eq(shifts.status, 'Aktif'),
        isNull(locations.deletedAt),
        eq(locations.status, 'Aktif'),
      ))
      .orderBy(desc(shifts.updatedAt), desc(shifts.id))
      .limit(1);

    const row = rows[0];
    if (!row) return null;
    const schedule = toScheduleRow(row as never);
    const todayDay = jakartaWeekdayName();
    return {
      ...schedule,
      today_day: todayDay,
      is_open_today: schedule.hari.includes(todayDay as ShiftDay),
    };
  },

  async findAll(_staffUserId: string): Promise<{
    schedules: StaffScheduleRow[];
    locations: StaffLocationRow[];
    locationMetrics: StaffLocationMetrics;
    activeShift: ActiveShiftInfo | null;
  }> {
    const [scheduleRows, allLocationRows, activeShift] = await Promise.all([
      db
        .select(scheduleSelection)
        .from(shifts)
        .innerJoin(locations, eq(locations.id, shifts.locationId))
        .where(isNull(shifts.deletedAt))
        .orderBy(desc(shifts.status), desc(shifts.createdAt), asc(shifts.namaShift)),
      db
        .select(locationSelection)
        .from(locations)
        .where(isNull(locations.deletedAt))
        .orderBy(asc(locations.alamat)),
      this.findActiveShift(),
    ]);

    const mappedLocations = allLocationRows.map((row) => toLocationRow(row as never));
    const activeLocations = mappedLocations.filter((location) => location.status === 'Aktif');
    return {
      schedules: scheduleRows.map((row) => toScheduleRow(row as never)),
      locations: activeLocations,
      locationMetrics: {
        total: mappedLocations.length,
        active: activeLocations.length,
        inactive: mappedLocations.length - activeLocations.length,
      },
      activeShift,
    };
  },

  async create(input: {
    name: string;
    checkInOpenTime?: string;
    startTime: string;
    endTime: string;
    days?: ShiftDay[];
    lateToleranceHours?: number;
    lateToleranceMinute?: number;
    lateToleranceMinutes?: number;
    allowCheckoutOutsideRadius?: boolean;
    locationId: number;
    status: ShiftStatus;
    staffUserId: string;
  }): Promise<string | null> {
    const normalizedDays = normalizeShiftDays(input.days);
    const checkInOpenTime = input.checkInOpenTime ?? computeDefaultCheckInOpenTime(input.startTime);
    const tolerance = resolveLateToleranceParts(input);
    const allowCheckoutOutsideRadius = input.allowCheckoutOutsideRadius ?? true;
    return db.transaction(async (tx) => {
      const availableLocation = await tx
        .select({ id: locations.id })
        .from(locations)
        .where(and(eq(locations.id, input.locationId), isNull(locations.deletedAt), eq(locations.status, 'Aktif')))
        .limit(1);
      if (!availableLocation[0]) return null;

      if (input.status === 'Aktif') {
        await tx
          .update(shifts)
          .set({ status: 'Non Aktif', updatedAt: sql`CURRENT_TIMESTAMP(6)` })
          .where(and(isNull(shifts.deletedAt), eq(shifts.status, 'Aktif')));
      }

      const result = await tx
        .insert(shifts)
        .values({
          namaShift: input.name,
          staffUserId: Number(input.staffUserId),
          locationId: input.locationId,
          checkInOpenTime,
          startShift: input.startTime,
          endShift: input.endTime,
          hari: normalizedDays,
          lateToleranceHours: tolerance.lateToleranceHours,
          lateToleranceMinute: tolerance.lateToleranceMinute,
          lateToleranceMinutes: tolerance.lateToleranceMinutes,
          allowCheckoutOutsideRadius,
          status: input.status,
        })
        .returning({ id: shifts.id });
      return result[0] ? String(result[0].id) : null;
    });
  },

  async update(
    id: string,
    input: {
      name: string;
      checkInOpenTime?: string;
      startTime: string;
      endTime: string;
      days?: ShiftDay[];
      lateToleranceHours?: number;
      lateToleranceMinute?: number;
      lateToleranceMinutes?: number;
      allowCheckoutOutsideRadius?: boolean;
      locationId: number;
      status: ShiftStatus;
      staffUserId: string;
    },
  ): Promise<boolean | null> {
    const normalizedDays = normalizeShiftDays(input.days);
    const checkInOpenTime = input.checkInOpenTime ?? computeDefaultCheckInOpenTime(input.startTime);
    const tolerance = resolveLateToleranceParts(input);
    const allowCheckoutOutsideRadius = input.allowCheckoutOutsideRadius ?? true;
    return db.transaction(async (tx) => {
      const availableLocation = await tx
        .select({ id: locations.id })
        .from(locations)
        .where(and(eq(locations.id, input.locationId), isNull(locations.deletedAt), eq(locations.status, 'Aktif')))
        .limit(1);
      if (!availableLocation[0]) return null;

      if (input.status === 'Aktif') {
        await tx
          .update(shifts)
          .set({ status: 'Non Aktif', updatedAt: sql`CURRENT_TIMESTAMP(6)` })
          .where(and(isNull(shifts.deletedAt), eq(shifts.status, 'Aktif'), ne(shifts.id, Number(id))));
      }

      const result = await tx
        .update(shifts)
        .set({
          namaShift: input.name,
          locationId: input.locationId,
          checkInOpenTime,
          startShift: input.startTime,
          endShift: input.endTime,
          hari: normalizedDays,
          lateToleranceHours: tolerance.lateToleranceHours,
          lateToleranceMinute: tolerance.lateToleranceMinute,
          lateToleranceMinutes: tolerance.lateToleranceMinutes,
          allowCheckoutOutsideRadius,
          status: input.status,
          updatedAt: sql`CURRENT_TIMESTAMP(6)`,
        })
        .where(and(eq(shifts.id, Number(id)), isNull(shifts.deletedAt)))
        .returning({ id: shifts.id });
      return Boolean(result[0]);
    });
  },

  async remove(id: string, _staffUserId: string): Promise<boolean> {
    const result = await db
      .update(shifts)
      .set({ status: 'Non Aktif', deletedAt: sql`CURRENT_TIMESTAMP(6)`, updatedAt: sql`CURRENT_TIMESTAMP(6)` })
      .where(and(eq(shifts.id, Number(id)), isNull(shifts.deletedAt)))
      .returning({ id: shifts.id });
    return Boolean(result[0]);
  },
};
