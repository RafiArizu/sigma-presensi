import { and, desc, eq, isNotNull, isNull, ne, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import {
  accountTokensInSigmaPresensi as accountTokens,
  consentRecordsInSigmaPresensi as consentRecords,
  pesertaInSigmaPresensi as peserta,
  placementsInSigmaPresensi as placements,
  sessionsInSigmaPresensi as sessions,
  shiftParticipantsInSigmaPresensi as shiftParticipants,
  usersInSigmaPresensi as users,
} from '../db/schema/schema.js';

export type UserRole = 'peserta' | 'staff_presensi' | 'super_admin';
export type UserStatus = 'active' | 'inactive' | 'invited';

export interface UserRow {
  id: string;
  user_name: string;
  email: string | null;
  password_hash: string | null;
  role: UserRole;
  status: UserStatus;
  deleted_at?: string | null;
}

const userSelection = {
  id: users.id,
  user_name: users.userName,
  email: users.email,
  password_hash: users.passwordHash,
  role: users.role,
  status: users.status,
};

const userAdminSelection = {
  ...userSelection,
  deleted_at: users.deletedAt,
};

type SelectedUser = typeof userSelection;

type UserQueryRow = {
  [key in keyof SelectedUser]: SelectedUser[key] extends typeof users.id
    ? number
    : SelectedUser[key] extends typeof users.userName
      ? string
      : SelectedUser[key] extends typeof users.email
        ? string | null
        : SelectedUser[key] extends typeof users.passwordHash
          ? string | null
          : SelectedUser[key] extends typeof users.role
            ? string
            : string;
} & { deleted_at?: string | null };

const toUserRow = (user: UserQueryRow): UserRow => ({
  id: String(user.id),
  user_name: user.user_name,
  email: user.email,
  password_hash: user.password_hash,
  role: user.role as UserRole,
  status: user.status as UserStatus,
  ...(user.deleted_at !== undefined ? { deleted_at: user.deleted_at } : {}),
});

const activeUserWhere = (condition?: ReturnType<typeof eq>) => condition
  ? and(condition, isNull(users.deletedAt))
  : isNull(users.deletedAt);

export const UserModel = {
  async findByEmail(email: string): Promise<UserRow | null> {
    const result = await db
      .select(userSelection)
      .from(users)
      .where(activeUserWhere(eq(users.email, email)))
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
      .where(ne(users.role, 'super_admin'))
      .orderBy(desc(users.createdAt), desc(users.id));
    return result.map((user) => toUserRow(user as UserQueryRow));
  },

  async findByIdIncludingDeleted(id: string): Promise<UserRow | null> {
    const result = await db
      .select(userAdminSelection)
      .from(users)
      .where(eq(users.id, Number(id)))
      .limit(1);
    return result[0] ? toUserRow(result[0] as UserQueryRow) : null;
  },

  async create(input: { userName: string; email: string; passwordHash: string; role: UserRole; status: UserStatus }): Promise<UserRow> {
    const result = await db
      .insert(users)
      .values({
        userName: input.userName,
        email: input.email,
        passwordHash: input.passwordHash,
        role: input.role,
        status: input.status,
      })
      .returning(userSelection);
    const user = result[0];
    if (!user) throw new Error('USER_CREATE_FAILED');
    return toUserRow(user as UserQueryRow);
  },

  async update(id: string, input: { userName: string; email: string; role: UserRole; status: UserStatus; passwordHash?: string }): Promise<UserRow | null> {
    const values = {
      userName: input.userName,
      email: input.email,
      role: input.role,
      status: input.status,
      ...(input.passwordHash ? { passwordHash: input.passwordHash } : {}),
    };
    const result = await db
      .update(users)
      .set(values)
      .where(eq(users.id, Number(id)))
      .returning(userSelection);
    return result[0] ? toUserRow(result[0] as UserQueryRow) : null;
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
      .returning(userAdminSelection);
    return result[0] ? toUserRow(result[0] as UserQueryRow) : null;
  },

  async permanentDelete(id: string): Promise<boolean> {
    const userId = Number(id);
    return db.transaction(async (tx) => {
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

