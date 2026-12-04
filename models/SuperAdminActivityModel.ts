import crypto from 'node:crypto';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { db } from '../db/client.js';
import {
  auditEventsInSigmaPresensi as auditEvents,
  usersInSigmaPresensi as users,
} from '../db/schema/schema.js';

export type SuperAdminActivityCategory = 'users' | 'building' | 'folder' | 'clock' | 'pin';

export type SuperAdminActivityItem = {
  id: string;
  action: string;
  label: string;
  category: SuperAdminActivityCategory;
  actorName: string;
  occurredAt: string;
};

const VALID_CATEGORIES = new Set<SuperAdminActivityCategory>(['users', 'building', 'folder', 'clock', 'pin']);

function resolveCategory(raw: unknown): SuperAdminActivityCategory {
  if (typeof raw === 'string' && VALID_CATEGORIES.has(raw as SuperAdminActivityCategory)) {
    return raw as SuperAdminActivityCategory;
  }
  return 'folder';
}

export const SuperAdminActivityModel = {
  async record(input: {
    actorUserId?: string;
    action: string;
    entityType: string;
    entityId?: string | null;
    label: string;
    category: SuperAdminActivityCategory;
  }): Promise<void> {
    const actorId = Number(input.actorUserId);
    if (!Number.isInteger(actorId) || actorId <= 0) return;

    try {
      await db.insert(auditEvents).values({
        actorUserId: actorId,
        authorityScope: 'super_admin',
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        requestId: crypto.randomUUID(),
        safeChanges: {
          label: input.label,
          category: input.category,
        },
      });
    } catch {
      // Do not fail primary admin mutation if audit recording encounters a transient or test-stub actor error.
    }
  },

  async listRecent(limit = 15): Promise<SuperAdminActivityItem[]> {
    const rows = await db
      .select({
        id: auditEvents.id,
        action: auditEvents.action,
        safeChanges: auditEvents.safeChanges,
        occurredAt: auditEvents.occurredAt,
        actorAccountName: users.namaAkun,
        actorUserName: users.userName,
      })
      .from(auditEvents)
      .innerJoin(users, eq(users.id, auditEvents.actorUserId))
      .where(and(
        eq(auditEvents.authorityScope, 'super_admin'),
        eq(users.role, 'super_admin'),
        isNull(users.deletedAt),
      ))
      .orderBy(desc(auditEvents.occurredAt), desc(auditEvents.id))
      .limit(limit);

    return rows.map((row) => {
      const payload = (typeof row.safeChanges === 'object' && row.safeChanges !== null
        ? row.safeChanges
        : {}) as { label?: unknown; category?: unknown };
      return {
        id: String(row.id),
        action: row.action,
        label: typeof payload.label === 'string' && payload.label.trim() ? payload.label : row.action,
        category: resolveCategory(payload.category),
        actorName: row.actorAccountName || row.actorUserName,
        occurredAt: row.occurredAt,
      };
    });
  },
};
