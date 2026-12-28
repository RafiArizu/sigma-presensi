import crypto from 'node:crypto';
import { and, desc, eq, isNotNull, isNull, ne, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import {
  accountTokensInSigmaPresensi as accountTokens,
  auditEventsInSigmaPresensi as auditEvents,
  consentRecordsInSigmaPresensi as consentRecords,
  pesertaInSigmaPresensi as peserta,
  placementsInSigmaPresensi as placements,
  sessionsInSigmaPresensi as sessions,
  shiftParticipantsInSigmaPresensi as shiftParticipants,
  usersInSigmaPresensi as users,
} from '../db/schema/schema.js';
import { logActivity, type ActivityLogInput } from '../adapters/activityLogger.js';
import { DEFAULT_ACCOUNT_PASSWORD, generateUniqueUsername, jakartaToday } from '../services/accountCredentials.js';
import { hashPassword } from '../services/password.js';

export type UserRole = 'peserta' | 'staff_presensi';
export type UserStatus = 'active' | 'inactive' | 'invited';

export interface UserRow {
  id: string;
  user_name: string;
  account_name?: string;
  email: string;
  phone?: string | null;
  password_hash: string | null;
  role: UserRole;
  status: UserStatus;
  deleted_at?: string | null;
}

const userSelection = {
  id: users.id,
  user_name: users.userName,
  account_name: sql<string>`COALESCE(NULLIF(${users.namaAkun}, ''), ${users.userName})`,
  email: users.email,
  password_hash: users.passwordHash,
  role: users.role,
  status: users.status,
};

const userAdminSelection = {
  ...userSelection,
  account_name: sql<string>`COALESCE(NULLIF(${users.namaAkun}, ''), NULLIF(${peserta.namaLengkap}, ''), ${users.userName})`,
  phone: sql<string | null>`COALESCE(NULLIF(${peserta.noTelp}, ''), NULLIF(${users.noTelp}, ''))`,
  deleted_at: users.deletedAt,
};

type SelectedUser = typeof userSelection;

type UserQueryRow = {
  [key in keyof SelectedUser]: SelectedUser[key] extends typeof users.id
    ? number
    : SelectedUser[key] extends typeof users.userName
      ? string
      : SelectedUser[key] extends typeof users.email
        ? string
        : SelectedUser[key] extends typeof users.passwordHash
          ? string | null
          : SelectedUser[key] extends typeof users.role
            ? string
            : string;
} & { account_name?: string; phone?: string | null; deleted_at?: string | null };

function requireEmail(email: string): string {
  const normalized = email.trim();
  if (!normalized) throw Object.assign(new Error('INVALID_USER_EMAIL'), { code: 'INVALID_USER_EMAIL' });
  return normalized;
}

const toUserRow = (user: UserQueryRow): UserRow => ({
  id: String(user.id),
  user_name: user.user_name,
  ...(user.account_name !== undefined ? { account_name: user.account_name } : {}),
  email: user.email,
  ...(user.phone !== undefined ? { phone: user.phone } : {}),
  password_hash: user.password_hash,
  role: user.role as UserRole,
  status: user.status as UserStatus,
  ...(user.deleted_at !== undefined ? { deleted_at: user.deleted_at } : {}),
});

const activeUserWhere = (condition?: ReturnType<typeof eq>) => condition
  ? and(condition, ne(users.role, 'super_admin'), isNull(users.deletedAt))
  : and(ne(users.role, 'super_admin'), isNull(users.deletedAt));

export const UserModel = {
  async findByEmail(email: string): Promise<UserRow | null> {
    const result = await db
      .select(userSelection)
      .from(users)
      .where(activeUserWhere(sql`lower(${users.email}) = lower(${email})`))
      .limit(1);
    return result[0] ? toUserRow(result[0] as UserQueryRow) : null;
  },

  async findByUsername(userName: string): Promise<UserRow | null> {
    const result = await db
      .select(userSelection)
      .from(users)
      .where(activeUserWhere(sql`lower(${users.userName}) = lower(${userName})`))
      .limit(1);
    return result[0] ? toUserRow(result[0] as UserQueryRow) : null;
  },

  async findById(id: string): Promise<UserRow | null> {
    const result = await db
      .select(userSelection)
      .from(users)
      .where(activeUserWhere(eq(users.id, Number(id))))
      .limit(1);
    return result[0] ? toUserRow(result[0] as UserQueryRow) : null;
  },

  async findAll(): Promise<UserRow[]> {
    const result = await db
      .select(userSelection)
      .from(users)
      .where(and(ne(users.role, 'super_admin'), isNull(users.deletedAt)))
      .orderBy(desc(users.createdAt), desc(users.id));
    return result.map((user) => toUserRow(user as UserQueryRow));
  },

  async findAllIncludingDeleted(): Promise<UserRow[]> {
    const result = await db
      .select(userAdminSelection)
      .from(users)
      .leftJoin(peserta, eq(peserta.userId, users.id))
      .where(ne(users.role, 'super_admin'))
      .orderBy(desc(users.createdAt), desc(users.id));
    return result.map((user) => toUserRow(user as UserQueryRow));
  },

  async findByIdIncludingDeleted(id: string): Promise<UserRow | null> {
    const result = await db
      .select(userAdminSelection)
      .from(users)
      .leftJoin(peserta, eq(peserta.userId, users.id))
      .where(eq(users.id, Number(id)))
      .limit(1);
    return result[0] ? toUserRow(result[0] as UserQueryRow) : null;
  },

  async create(input: { accountName: string; email: string; phone?: string | null; role: UserRole; status: UserStatus }): Promise<UserRow> {
    const email = requireEmail(input.email);
    const createdId = await db.transaction(async (tx) => {
      const userName = await generateUniqueUsername(
        tx,
        input.accountName,
        jakartaToday(),
        input.role === 'peserta' ? 'peserta' : 'staff',
      );
      const passwordHash = await hashPassword(DEFAULT_ACCOUNT_PASSWORD);
      const result = await tx
        .insert(users)
        .values({
          userName,
          namaAkun: input.accountName,
          email,
          noTelp: input.phone ?? null,
          passwordHash,
          role: input.role,
          status: input.status,
        })
        .returning({ id: users.id });
      const created = result[0];
      if (!created) throw new Error('USER_CREATE_FAILED');
      return created.id;
    });
    const user = await this.findByIdIncludingDeleted(String(createdId));
    if (!user) throw new Error('USER_CREATE_FAILED');
    return user;
  },

  async update(id: string, input: { userName: string; accountName?: string; email: string; phone?: string | null; role: UserRole; status: UserStatus; passwordHash?: string; actorUserId?: string }): Promise<UserRow | null> {
    const email = requireEmail(input.email);
    const userId = Number(id);
    let pendingStatusAudit: ActivityLogInput | null = null;
    const updatedId = await db.transaction(async (tx) => {
      const currentRows = await tx
        .select({ role: users.role, status: users.status })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
      const current = currentRows[0];
      if (!current) return null;

      const values = {
        userName: input.userName,
        ...(input.accountName !== undefined ? { namaAkun: input.accountName } : {}),
        email,
        noTelp: input.phone ?? null,
        role: input.role,
        status: input.status,
        ...(input.passwordHash ? { passwordHash: input.passwordHash } : {}),
        updatedAt: sql`CURRENT_TIMESTAMP(6)`,
      };
      const result = await tx
        .update(users)
        .set(values)
        .where(eq(users.id, userId))
        .returning({ id: users.id });
      if (!result[0]) return null;
      if (input.phone || input.accountName !== undefined) {
        await tx
          .update(peserta)
          .set({
            ...(input.accountName !== undefined ? { namaLengkap: input.accountName } : {}),
            ...(input.phone ? { noTelp: input.phone } : {}),
            updatedAt: sql`CURRENT_TIMESTAMP(6)`,
          })
          .where(eq(peserta.userId, userId));
      }
      if ((current.role === 'peserta' || input.role === 'peserta') && current.status !== input.status) {
        const statusChangePayload: ActivityLogInput = {
          actorUserId: input.actorUserId ? Number(input.actorUserId) : null,
          authorityScope: 'admin_users',
          action: 'participant_account_status_changed',
          entityType: 'participant_account',
          entityId: String(userId),
          requestId: crypto.randomUUID(),
          safeChanges: {
            previousStatus: current.status,
            nextStatus: input.status,
            effectiveDate: jakartaToday(),
          },
        };
        // Kept in PostgreSQL because attendance calendar queries participant_account history for active/inactive intervals.
        await tx.insert(auditEvents).values({
          actorUserId: statusChangePayload.actorUserId,
          authorityScope: statusChangePayload.authorityScope,
          action: statusChangePayload.action,
          entityType: statusChangePayload.entityType,
          entityId: statusChangePayload.entityId,
          requestId: statusChangePayload.requestId!,
          safeChanges: statusChangePayload.safeChanges,
        });
        pendingStatusAudit = statusChangePayload;
      }
      return result[0].id;
    });
    if (pendingStatusAudit) {
      logActivity(pendingStatusAudit);
    }
    if (!updatedId) return null;
    return this.findByIdIncludingDeleted(String(updatedId));
  },

  async delete(id: string): Promise<boolean> {
    const result = await db
      .update(users)
      .set({ deletedAt: sql`CURRENT_TIMESTAMP(6)`, updatedAt: sql`CURRENT_TIMESTAMP(6)` })
      .where(and(eq(users.id, Number(id)), isNull(users.deletedAt)));
    return (result.rowCount ?? 0) > 0;
  },

  async restore(id: string): Promise<UserRow | null> {
    const result = await db
      .update(users)
      .set({ deletedAt: null, updatedAt: sql`CURRENT_TIMESTAMP(6)` })
      .where(and(eq(users.id, Number(id)), isNotNull(users.deletedAt), ne(users.role, 'super_admin')))
      .returning({ id: users.id });
    if (!result[0]) return null;
    return this.findByIdIncludingDeleted(id);
  },

  async permanentDelete(id: string): Promise<boolean> {
    const userId = Number(id);
    return db.transaction(async (tx) => {
      await tx.update(auditEvents).set({ actorUserId: null }).where(eq(auditEvents.actorUserId, userId));
      await tx.delete(auditEvents).where(and(eq(auditEvents.entityType, 'participant_account'), eq(auditEvents.entityId, String(userId))));
      await tx.delete(sessions).where(eq(sessions.userId, userId));
      await tx.delete(accountTokens).where(eq(accountTokens.userId, userId));
      await tx.delete(consentRecords).where(eq(consentRecords.userId, userId));
      await tx.delete(shiftParticipants).where(eq(shiftParticipants.participantUserId, userId));
      await tx.delete(placements).where(eq(placements.participantUserId, userId));
      await tx.delete(peserta).where(eq(peserta.userId, userId));
      const result = await tx
        .delete(users)
        .where(and(eq(users.id, userId), ne(users.role, 'super_admin')));
      return (result.rowCount ?? 0) > 0;
    });
  },
};

