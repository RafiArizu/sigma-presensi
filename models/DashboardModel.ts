import { asc, eq, isNull, ne, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { attendanceInSigmaPresensi as attendance, attendancePhotosInSigmaPresensi as photos, usersInSigmaPresensi as users } from '../db/schema/schema.js';
import { SuperAdminActivityModel, type SuperAdminActivityItem } from './SuperAdminActivityModel.js';

export type DashboardStats = {
  metrics: { participants: number; staff: number; photos: number; overload: 'safe' | 'warning' | 'danger' };
  attendanceTrend: Array<{ day: string; total: number }>;
  storage: Array<{ status: string; total: number }>;
  activities: SuperAdminActivityItem[];
};

export const DashboardModel = {
  async getStats(): Promise<DashboardStats> {
    const [counts, attendanceTrend, storage, activities] = await Promise.all([
      db
        .select({
          participants: sql<number>`count(*) filter (where ${users.role} = 'peserta')`.mapWith(Number),
          staff: sql<number>`count(*) filter (where ${users.role} = 'staff_presensi')`.mapWith(Number),
        })
        .from(users)
        .where(ne(users.role, 'super_admin')),
      db.execute(sql`
        select day::date::text as day, count(${attendance.id})::int as total
        from generate_series(
          (current_date - interval '6 days')::date,
          current_date,
          interval '1 day'
        ) as days(day)
        left join ${attendance}
          on ${attendance.occurredAtServer} >= days.day
         and ${attendance.occurredAtServer} < days.day + interval '1 day'
        group by day
        order by day
      `),
      db
        .select({ status: photos.status, total: sql<number>`count(*)`.mapWith(Number) })
        .from(photos)
        .where(isNull(photos.deletedAt))
        .groupBy(photos.status)
        .orderBy(asc(photos.status)),
      SuperAdminActivityModel.listRecent(15),
    ]);

    const photoCount = await db
      .select({ total: sql<number>`count(*)`.mapWith(Number) })
      .from(photos)
      .where(isNull(photos.deletedAt));
    const photoTotal = Number(photoCount[0]?.total ?? 0);
    const overload = photoTotal > 80 ? 'danger' : photoTotal > 50 ? 'warning' : 'safe';
    const trendRows = attendanceTrend.rows as unknown as Array<{ day: string; total: number }>;

    return {
      metrics: {
        participants: Number(counts[0]?.participants ?? 0),
        staff: Number(counts[0]?.staff ?? 0),
        photos: photoTotal,
        overload,
      },
      attendanceTrend: trendRows.map((item) => ({ day: item.day, total: Number(item.total) })),
      storage: storage.map((item) => ({ status: item.status, total: Number(item.total) })),
      activities,
    };
  },
};
