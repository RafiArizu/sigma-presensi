import { afterAll, describe, expect, it } from 'vitest';
import { eq, inArray } from 'drizzle-orm';
import { pool } from '../config/database.js';
import { db } from '../db/client.js';
import {
  auditEventsInSigmaPresensi as auditEvents,
  usersInSigmaPresensi as users,
} from '../db/schema/schema.js';
import { DashboardModel } from '../models/DashboardModel.js';
import { SuperAdminActivityModel } from '../models/SuperAdminActivityModel.js';

describe('Dashboard Drizzle model', () => {
  it('keeps dashboard response shape including Super Admin activities', async () => {
    const result = await DashboardModel.getStats();
    expect(result.metrics).toEqual(expect.objectContaining({ participants: expect.any(Number), staff: expect.any(Number), photos: expect.any(Number), overload: expect.stringMatching(/^(safe|warning|danger)$/) }));
    expect(result.attendanceTrend).toHaveLength(7);
    expect(result.storage).toEqual(expect.any(Array));
    expect(result.activities).toEqual(expect.any(Array));
  });

  it('records and lists only super_admin activities in Log Activity', async () => {
    const [superAdmin] = await db.select({ id: users.id }).from(users).where(eq(users.role, 'super_admin')).limit(1);
    const [staffUser] = await db.select({ id: users.id }).from(users).where(eq(users.role, 'staff_presensi')).limit(1);
    if (!superAdmin) return;

    const uniqueTag = `Test Activity ${Date.now()}`;
    const staffTag = `Staff Activity ${Date.now()}`;
    const insertedActions = [uniqueTag, staffTag];

    try {
      await SuperAdminActivityModel.record({
        actorUserId: String(superAdmin.id),
        action: uniqueTag,
        entityType: 'user',
        entityId: '999',
        label: uniqueTag,
        category: 'users',
      });

      if (staffUser) {
        await SuperAdminActivityModel.record({
          actorUserId: String(staffUser.id),
          action: staffTag,
          entityType: 'institution',
          entityId: '999',
          label: staffTag,
          category: 'building',
        });
      }

      const recent = await SuperAdminActivityModel.listRecent(20);
      expect(recent.some((item) => item.label === uniqueTag)).toBe(true);
      expect(recent.some((item) => item.label === staffTag)).toBe(false);
    } finally {
      await db.delete(auditEvents).where(inArray(auditEvents.action, insertedActions));
    }
  });
});

afterAll(async () => { await pool.end(); });
