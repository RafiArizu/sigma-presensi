import { and, countDistinct, desc, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { locationInSigmaPresensi as locations, placementsInSigmaPresensi as placements, shiftsInSigmaPresensi as shifts } from '../db/schema/schema.js';

export type LocationStatus = 'Non Aktif' | 'Aktif';

export interface LocationRow {
  id: string;
  alamat: string;
  latitude: string;
  longitude: string;
  radius_meters: string;
  status: LocationStatus;
  created_by: string;
  created_at: Date;
  deleted_at: Date | null;
  participants: number;
}

type LocationQueryRow = {
  id: number;
  alamat: string;
  latitude: string;
  longitude: string;
  radius_meters: string;
  status: string;
  created_by: number;
  created_at: string;
  deleted_at: string | null;
  participants: number;
};

const toLocationRow = (location: LocationQueryRow): LocationRow => ({
  id: String(location.id),
  alamat: location.alamat,
  latitude: location.latitude,
  longitude: location.longitude,
  radius_meters: location.radius_meters,
  status: location.status as LocationStatus,
  created_by: String(location.created_by),
  created_at: new Date(location.created_at),
  deleted_at: location.deleted_at ? new Date(location.deleted_at) : null,
  participants: Number(location.participants),
});

const locationSelection = {
  id: locations.id,
  alamat: locations.alamat,
  latitude: locations.latitude,
  longitude: locations.longitude,
  radius_meters: locations.radiusMeters,
  status: locations.status,
  created_by: locations.createdBy,
  created_at: locations.createdAt,
  deleted_at: locations.deletedAt,
  participants: countDistinct(placements.participantUserId).mapWith(Number),
};

const locationQuery = (condition = isNull(locations.deletedAt)) => db
  .select(locationSelection)
  .from(locations)
  .leftJoin(
    shifts,
    and(
      eq(shifts.locationId, locations.id),
      eq(shifts.status, 'Aktif'),
      isNull(shifts.deletedAt),
    ),
  )
  .leftJoin(
    placements,
    and(
      isNotNull(shifts.id),
      eq(placements.status, 'Aktif'),
      isNull(placements.deletedAt),
    ),
  )
  .where(condition)
  .groupBy(locations.id);

const toLocationQueryRow = (location: Omit<LocationQueryRow, 'participants'> & { participants?: number }): LocationQueryRow => ({
  ...location,
  participants: location.participants ?? 0,
});

export const LocationModel = {
  async findById(id: string): Promise<LocationRow | null> {
    const result = await locationQuery(and(eq(locations.id, Number(id)), isNull(locations.deletedAt)));
    return result[0] ? toLocationRow(result[0] as LocationQueryRow) : null;
  },

  async findAll(): Promise<LocationRow[]> {
    const result = await locationQuery().orderBy(desc(locations.createdAt));
    return result.map((location) => toLocationRow(location as LocationQueryRow));
  },

  async create(input: { alamat: string; latitude: number; longitude: number; radiusMeters: number; status: LocationStatus; createdBy: string }): Promise<LocationRow> {
    const result = await db
      .insert(locations)
      .values({
        alamat: input.alamat,
        latitude: String(input.latitude),
        longitude: String(input.longitude),
        radiusMeters: String(input.radiusMeters),
        status: input.status,
        createdBy: Number(input.createdBy),
      })
      .returning({
        id: locations.id,
        alamat: locations.alamat,
        latitude: locations.latitude,
        longitude: locations.longitude,
        radius_meters: locations.radiusMeters,
        status: locations.status,
        created_by: locations.createdBy,
        created_at: locations.createdAt,
        deleted_at: locations.deletedAt,
      });
    const location = result[0];
    if (!location) throw new Error('LOCATION_CREATE_FAILED');
    return toLocationRow(toLocationQueryRow(location));
  },

  async update(id: string, input: { alamat: string; latitude: number; longitude: number; radiusMeters: number; status: LocationStatus }): Promise<LocationRow | null> {
    const result = await db
      .update(locations)
      .set({
        alamat: input.alamat,
        latitude: String(input.latitude),
        longitude: String(input.longitude),
        radiusMeters: String(input.radiusMeters),
        status: input.status,
      })
      .where(and(eq(locations.id, Number(id)), isNull(locations.deletedAt)))
      .returning({
        id: locations.id,
        alamat: locations.alamat,
        latitude: locations.latitude,
        longitude: locations.longitude,
        radius_meters: locations.radiusMeters,
        status: locations.status,
        created_by: locations.createdBy,
        created_at: locations.createdAt,
        deleted_at: locations.deletedAt,
      });
    const location = result[0];
    return location ? toLocationRow(toLocationQueryRow(location)) : null;
  },

  async remove(id: string): Promise<boolean> {
    const result = await db
      .update(locations)
      .set({ deletedAt: sql`CURRENT_TIMESTAMP(6)` })
      .where(and(eq(locations.id, Number(id)), isNull(locations.deletedAt)));
    return (result.rowCount ?? 0) > 0;
  },
};
