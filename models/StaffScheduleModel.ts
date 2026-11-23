import { and, asc, desc, eq, isNull } from 'drizzle-orm';
import { db } from '../db/client.js';
import { locationInSigmaPresensi as locations, shiftsInSigmaPresensi as shifts } from '../db/schema/schema.js';

export type ShiftStatus = 'Aktif' | 'Non Aktif';

export interface StaffScheduleRow {
  shift_id: string;
  nama_shift: string;
  start_shift: string;
  end_shift: string;
  shift_status: ShiftStatus;
  location_id: string;
  alamat: string;
  radius_meters: string;
}

export interface StaffLocationRow {
  id: string;
  alamat: string;
  latitude: string;
  longitude: string;
  radius_meters: string;
  status: ShiftStatus;
}

const scheduleSelection = {
  shift_id: shifts.id,
  nama_shift: shifts.namaShift,
  start_shift: shifts.startShift,
  end_shift: shifts.endShift,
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

const toScheduleRow = (row: typeof scheduleSelection extends never ? never : {
  shift_id: number;
  nama_shift: string;
  start_shift: string;
  end_shift: string;
  shift_status: string;
  location_id: number;
  alamat: string;
  radius_meters: string;
}): StaffScheduleRow => ({
  shift_id: String(row.shift_id),
  nama_shift: row.nama_shift,
  start_shift: row.start_shift,
  end_shift: row.end_shift,
  shift_status: row.shift_status as ShiftStatus,
  location_id: String(row.location_id),
  alamat: row.alamat,
  radius_meters: row.radius_meters,
});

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
  async findAll(staffUserId: string): Promise<{ schedules: StaffScheduleRow[]; locations: StaffLocationRow[] }> {
    const [scheduleRows, locationRows] = await Promise.all([
      db
        .select(scheduleSelection)
        .from(shifts)
        .innerJoin(locations, eq(locations.id, shifts.locationId))
        .where(and(eq(shifts.staffUserId, Number(staffUserId)), isNull(shifts.deletedAt)))
        .orderBy(desc(shifts.createdAt), asc(shifts.namaShift)),
      db
        .select(locationSelection)
        .from(locations)
        .where(and(isNull(locations.deletedAt), eq(locations.status, 'Aktif')))
        .orderBy(asc(locations.alamat)),
    ]);

    return {
      schedules: scheduleRows.map((row) => toScheduleRow(row as never)),
      locations: locationRows.map((row) => toLocationRow(row as never)),
    };
  },

  async create(input: { name: string; startTime: string; endTime: string; locationId: number; status: ShiftStatus; staffUserId: string }): Promise<string | null> {
    return db.transaction(async (tx) => {
      const availableLocation = await tx
        .select({ id: locations.id })
        .from(locations)
        .where(and(eq(locations.id, input.locationId), isNull(locations.deletedAt), eq(locations.status, 'Aktif')))
        .limit(1);
      if (!availableLocation[0]) return null;

      const result = await tx
        .insert(shifts)
        .values({
          namaShift: input.name,
          staffUserId: Number(input.staffUserId),
          locationId: input.locationId,
          startShift: input.startTime,
          endShift: input.endTime,
          status: input.status,
        })
        .returning({ id: shifts.id });
      return result[0] ? String(result[0].id) : null;
    });
  },

  async update(id: string, input: { name: string; startTime: string; endTime: string; locationId: number; status: ShiftStatus; staffUserId: string }): Promise<boolean | null> {
    return db.transaction(async (tx) => {
      const availableLocation = await tx
        .select({ id: locations.id })
        .from(locations)
        .where(and(eq(locations.id, input.locationId), isNull(locations.deletedAt), eq(locations.status, 'Aktif')))
        .limit(1);
      if (!availableLocation[0]) return null;

      const result = await tx
        .update(shifts)
        .set({
          namaShift: input.name,
          locationId: input.locationId,
          startShift: input.startTime,
          endShift: input.endTime,
          status: input.status,
          updatedAt: 'CURRENT_TIMESTAMP(6)',
        })
        .where(and(eq(shifts.id, Number(id)), eq(shifts.staffUserId, Number(input.staffUserId)), isNull(shifts.deletedAt)))
        .returning({ id: shifts.id });
      return Boolean(result[0]);
    });
  },

  async remove(id: string, staffUserId: string): Promise<boolean> {
    const result = await db
      .update(shifts)
      .set({ status: 'Non Aktif', deletedAt: new Date().toISOString(), updatedAt: new Date().toISOString() })
      .where(and(eq(shifts.id, Number(id)), eq(shifts.staffUserId, Number(staffUserId)), isNull(shifts.deletedAt)))
      .returning({ id: shifts.id });
    return Boolean(result[0]);
  },
};

