import crypto from 'node:crypto';
import { and, eq, isNull, ne, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import {
  auditEventsInSigmaPresensi as auditEvents,
  usersInSigmaPresensi as users,
} from '../db/schema/schema.js';
import { jakartaToday, validateAccountName } from './accountCredentials.js';
import { hashPassword, verifyPassword } from './password.js';
import { normalizeIndonesianMobilePhone } from './phone.js';
import { revokeUserExpressSessions } from './StaffAccountAdmin.service.js';

export type StaffProfileDetail = {
  id: string;
  user_name: string;
  account_name: string;
  email: string;
  no_telp: string | null;
  role: 'staff_presensi';
  status: 'active' | 'inactive' | 'invited';
};

/** Loads active Staff Presensi profile metadata without exposing sensitive credentials. */
export async function getStaffProfile(staffUserId: number): Promise<StaffProfileDetail | null> {
  const rows = await db
    .select({
      id: users.id,
      userName: users.userName,
      namaAkun: users.namaAkun,
      email: users.email,
      noTelp: users.noTelp,
      role: users.role,
      status: users.status,
    })
    .from(users)
    .where(and(
      eq(users.id, staffUserId),
      eq(users.role, 'staff_presensi'),
      isNull(users.deletedAt),
    ))
    .limit(1);

  const row = rows[0];
  if (!row) return null;

  return {
    id: String(row.id),
    user_name: row.userName,
    account_name: row.namaAkun || row.userName,
    email: row.email,
    no_telp: row.noTelp ?? null,
    role: 'staff_presensi',
    status: row.status as StaffProfileDetail['status'],
  };
}

/** Updates Staff Presensi display account name, email, and optional Indonesian phone number. */
export async function updateStaffProfile(input: {
  staffUserId: number;
  accountName?: string;
  email?: string;
  phone?: string | null;
}): Promise<StaffProfileDetail | null> {
  const trimmedName = input.accountName !== undefined
    ? validateAccountName(input.accountName)
    : undefined;
  const normalizedEmail = input.email !== undefined ? input.email.trim().toLowerCase() : undefined;
  let normalizedPhone: string | null | undefined = input.phone === undefined ? undefined : null;
  if (input.phone && input.phone.trim().length > 0) {
    normalizedPhone = normalizeIndonesianMobilePhone(input.phone);
    if (!normalizedPhone) {
      throw Object.assign(new Error('INVALID_PHONE'), {
        code: 'INVALID_PHONE',
        message: 'Nomor telepon tidak valid. Gunakan format Indonesia (08... atau +628...).',
      });
    }
  }

  return db.transaction(async (tx) => {
    if (normalizedEmail !== undefined) {
      const conflict = await tx
        .select({ id: users.id })
        .from(users)
        .where(and(
          sql`lower(${users.email}) = lower(${normalizedEmail})`,
          ne(users.id, input.staffUserId),
          isNull(users.deletedAt),
        ))
        .limit(1);
      if (conflict[0]) {
        throw Object.assign(new Error('STAFF_EMAIL_EXISTS'), {
          code: 'STAFF_EMAIL_EXISTS',
          message: 'Email sudah digunakan oleh akun lain.',
        });
      }
    }

    const updated = await tx
      .update(users)
      .set({
        ...(trimmedName !== undefined ? { namaAkun: trimmedName } : {}),
        ...(normalizedEmail !== undefined ? { email: normalizedEmail } : {}),
        ...(normalizedPhone !== undefined ? { noTelp: normalizedPhone } : {}),
        updatedAt: sql`CURRENT_TIMESTAMP(6)`,
      })
      .where(and(
        eq(users.id, input.staffUserId),
        eq(users.role, 'staff_presensi'),
        eq(users.status, 'active'),
        isNull(users.deletedAt),
      ))
      .returning({
        id: users.id,
        userName: users.userName,
        namaAkun: users.namaAkun,
        email: users.email,
        noTelp: users.noTelp,
        status: users.status,
      });

    const row = updated[0];
    if (!row) return null;

    await tx.insert(auditEvents).values({
      actorUserId: input.staffUserId,
      authorityScope: 'staff_presensi',
      action: 'staff_profile_updated',
      entityType: 'user',
      entityId: String(row.id),
      requestId: crypto.randomUUID(),
      safeChanges: { updatedOn: jakartaToday() },
    });

    return {
      id: String(row.id),
      user_name: row.userName,
      account_name: row.namaAkun || row.userName,
      email: row.email,
      no_telp: row.noTelp ?? null,
      role: 'staff_presensi',
      status: row.status as StaffProfileDetail['status'],
    };
  });
}

/** Verifies current password, updates hash with Argon2id, and revokes other active sessions. */
export async function changeStaffPassword(input: {
  staffUserId: number;
  currentPassword: string;
  newPassword: string;
  currentSessionId?: string;
}): Promise<{ changed: true } | null> {
  const rows = await db
    .select({
      id: users.id,
      passwordHash: users.passwordHash,
      status: users.status,
    })
    .from(users)
    .where(and(
      eq(users.id, input.staffUserId),
      eq(users.role, 'staff_presensi'),
      isNull(users.deletedAt),
    ))
    .limit(1);

  const user = rows[0];
  if (!user || user.status !== 'active') return null;

  const isCurrentValid = user.passwordHash
    ? await verifyPassword(user.passwordHash, input.currentPassword)
    : false;
  if (!isCurrentValid) {
    throw Object.assign(new Error('INVALID_CURRENT_PASSWORD'), {
      code: 'INVALID_CURRENT_PASSWORD',
      message: 'Password saat ini tidak sesuai.',
    });
  }

  if (input.currentPassword === input.newPassword) {
    throw Object.assign(new Error('SAME_PASSWORD'), {
      code: 'SAME_PASSWORD',
      message: 'Password baru tidak boleh sama dengan password saat ini.',
    });
  }

  const nextHash = await hashPassword(input.newPassword);
  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({
        passwordHash: nextHash,
        updatedAt: sql`CURRENT_TIMESTAMP(6)`,
      })
      .where(eq(users.id, user.id));

    await tx.insert(auditEvents).values({
      actorUserId: input.staffUserId,
      authorityScope: 'staff_presensi',
      action: 'staff_password_changed',
      entityType: 'user',
      entityId: String(user.id),
      requestId: crypto.randomUUID(),
      safeChanges: { updatedOn: jakartaToday() },
    });
  });

  await revokeUserExpressSessions(user.id, input.currentSessionId);
  return { changed: true };
}
