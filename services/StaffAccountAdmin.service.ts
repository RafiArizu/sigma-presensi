import crypto from 'node:crypto';
import { and, asc, eq, isNull, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { pool } from '../config/database.js';
import { db } from '../db/client.js';
import {
  auditEventsInSigmaPresensi as auditEvents,
  usersInSigmaPresensi as users,
} from '../db/schema/schema.js';
import { generateUniqueUsername, jakartaToday } from './accountCredentials.js';
import { hashPassword } from './password.js';
import { normalizeIndonesianMobilePhone } from './phone.js';

export type StaffAccountSummary = {
  id: string;
  user_name: string;
  account_name: string;
  email: string;
  no_telp: string | null;
  status: 'active' | 'inactive' | 'invited';
  deleted_at: string | null;
};

const createStaffSchema = z.object({
  name: z.string().trim().min(2, 'Nama akun minimal 2 karakter.').max(150, 'Nama akun maksimal 150 karakter.'),
  email: z.string().trim().min(1, 'Email wajib diisi.').email('Format email tidak valid.').max(254),
  phone: z.string().trim().max(32).optional().nullable(),
  password: z.string().min(8, 'Password minimal 8 karakter.').max(128, 'Password maksimal 128 karakter.'),
  status: z.enum(['active', 'inactive']).default('active'),
});

const passwordSchema = z.string().min(8, 'Password minimal 8 karakter.').max(128, 'Password maksimal 128 karakter.');

/** Deletes persisted Express sessions belonging to a user, optionally keeping the current session ID. */
export async function revokeUserExpressSessions(userId: number, keepSessionId?: string): Promise<number> {
  const userIdText = String(userId);
  if (keepSessionId) {
    const result = await pool.query(
      `DELETE FROM public.express_sessions WHERE sess::jsonb ->> 'userId' = $1 AND sid <> $2`,
      [userIdText, keepSessionId],
    );
    return result.rowCount ?? 0;
  }

  const result = await pool.query(
    `DELETE FROM public.express_sessions WHERE sess::jsonb ->> 'userId' = $1`,
    [userIdText],
  );
  return result.rowCount ?? 0;
}

async function findStaffByIdentifier(identifier: string) {
  const trimmed = identifier.trim();
  if (!trimmed) return null;

  const isNumeric = /^\d+$/.test(trimmed);
  const rows = await db
    .select({
      id: users.id,
      userName: users.userName,
      namaAkun: users.namaAkun,
      email: users.email,
      noTelp: users.noTelp,
      status: users.status,
      deletedAt: users.deletedAt,
    })
    .from(users)
    .where(and(
      eq(users.role, 'staff_presensi'),
      isNumeric
        ? eq(users.id, Number(trimmed))
        : or(
            sql`lower(${users.email}) = lower(${trimmed})`,
            sql`lower(${users.userName}) = lower(${trimmed})`,
          ),
    ))
    .limit(1);

  return rows[0] ?? null;
}

/** Lists all staff_presensi accounts without exposing password hashes. */
export async function listStaffAccounts(): Promise<StaffAccountSummary[]> {
  const rows = await db
    .select({
      id: users.id,
      userName: users.userName,
      namaAkun: users.namaAkun,
      email: users.email,
      noTelp: users.noTelp,
      status: users.status,
      deletedAt: users.deletedAt,
    })
    .from(users)
    .where(eq(users.role, 'staff_presensi'))
    .orderBy(asc(users.id));

  return rows.map((row) => ({
    id: String(row.id),
    user_name: row.userName,
    account_name: row.namaAkun ?? row.userName,
    email: row.email,
    no_telp: row.noTelp ?? null,
    status: row.status as StaffAccountSummary['status'],
    deleted_at: row.deletedAt ?? null,
  }));
}

/** Creates a staff_presensi account using an explicit password (never a hardcoded default). */
export async function createStaffAccountViaCli(input: {
  name: string;
  email: string;
  phone?: string | null;
  password: string;
  status?: 'active' | 'inactive';
}): Promise<StaffAccountSummary> {
  const parsed = createStaffSchema.safeParse(input);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? 'Input akun staff tidak valid.';
    throw Object.assign(new Error('INVALID_STAFF_INPUT'), { code: 'INVALID_STAFF_INPUT', message: firstIssue });
  }

  let normalizedPhone: string | null = null;
  if (parsed.data.phone && parsed.data.phone.trim().length > 0) {
    normalizedPhone = normalizeIndonesianMobilePhone(parsed.data.phone);
    if (!normalizedPhone) {
      throw Object.assign(new Error('INVALID_PHONE'), {
        code: 'INVALID_PHONE',
        message: 'Nomor telepon tidak valid. Gunakan format Indonesia (08... atau +628...).',
      });
    }
  }

  const passwordHash = await hashPassword(parsed.data.password);

  const created = await db.transaction(async (tx) => {
    const existingEmail = await tx
      .select({ id: users.id })
      .from(users)
      .where(sql`lower(${users.email}) = lower(${parsed.data.email})`)
      .limit(1);
    if (existingEmail[0]) {
      throw Object.assign(new Error('USER_EMAIL_EXISTS'), {
        code: 'USER_EMAIL_EXISTS',
        message: 'Email sudah terdaftar.',
      });
    }

    const userName = await generateUniqueUsername(tx, parsed.data.name, jakartaToday(), 'staff');
    const inserted = await tx
      .insert(users)
      .values({
        userName,
        namaAkun: parsed.data.name,
        email: parsed.data.email,
        noTelp: normalizedPhone,
        passwordHash,
        role: 'staff_presensi',
        status: parsed.data.status,
      })
      .returning({
        id: users.id,
        userName: users.userName,
        namaAkun: users.namaAkun,
        email: users.email,
        noTelp: users.noTelp,
        status: users.status,
        deletedAt: users.deletedAt,
      });

    const row = inserted[0];
    if (!row) throw new Error('STAFF_CREATE_FAILED');

    await tx.insert(auditEvents).values({
      actorUserId: null,
      authorityScope: 'system_cli',
      action: 'staff_account_created',
      entityType: 'user',
      entityId: String(row.id),
      requestId: crypto.randomUUID(),
      safeChanges: {
        role: 'staff_presensi',
        status: row.status,
      },
    });

    return row;
  });

  return {
    id: String(created.id),
    user_name: created.userName,
    account_name: created.namaAkun ?? created.userName,
    email: created.email,
    no_telp: created.noTelp ?? null,
    status: created.status as StaffAccountSummary['status'],
    deleted_at: created.deletedAt ?? null,
  };
}

/** Activates or deactivates a staff_presensi account and revokes active sessions on deactivation. */
export async function setStaffAccountStatusViaCli(input: {
  identifier: string;
  status: 'active' | 'inactive';
}): Promise<StaffAccountSummary | null> {
  const target = await findStaffByIdentifier(input.identifier);
  if (!target) return null;

  const updatedRows = await db.transaction(async (tx) => {
    const rows = await tx
      .update(users)
      .set({
        status: input.status,
        deletedAt: input.status === 'active' ? null : target.deletedAt,
        updatedAt: sql`CURRENT_TIMESTAMP(6)`,
      })
      .where(and(eq(users.id, target.id), eq(users.role, 'staff_presensi')))
      .returning({
        id: users.id,
        userName: users.userName,
        namaAkun: users.namaAkun,
        email: users.email,
        noTelp: users.noTelp,
        status: users.status,
        deletedAt: users.deletedAt,
      });

    if (rows[0]) {
      await tx.insert(auditEvents).values({
        actorUserId: null,
        authorityScope: 'system_cli',
        action: 'staff_account_status_changed',
        entityType: 'user',
        entityId: String(target.id),
        requestId: crypto.randomUUID(),
        safeChanges: {
          previousStatus: target.status,
          nextStatus: input.status,
        },
      });
    }

    return rows;
  });

  const updated = updatedRows[0];
  if (!updated) return null;

  if (input.status === 'inactive') {
    await revokeUserExpressSessions(updated.id);
  }

  return {
    id: String(updated.id),
    user_name: updated.userName,
    account_name: updated.namaAkun ?? updated.userName,
    email: updated.email,
    no_telp: updated.noTelp ?? null,
    status: updated.status as StaffAccountSummary['status'],
    deleted_at: updated.deletedAt ?? null,
  };
}

/** Resets a staff_presensi password and revokes all active sessions for that account. */
export async function resetStaffPasswordViaCli(input: {
  identifier: string;
  newPassword: string;
}): Promise<{ id: string; user_name: string; email: string; revokedSessions: number } | null> {
  const parsedPassword = passwordSchema.safeParse(input.newPassword);
  if (!parsedPassword.success) {
    throw Object.assign(new Error('INVALID_PASSWORD'), {
      code: 'INVALID_PASSWORD',
      message: parsedPassword.error.issues[0]?.message ?? 'Password baru tidak valid.',
    });
  }

  const target = await findStaffByIdentifier(input.identifier);
  if (!target || target.deletedAt) return null;

  const nextHash = await hashPassword(parsedPassword.data);
  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({
        passwordHash: nextHash,
        updatedAt: sql`CURRENT_TIMESTAMP(6)`,
      })
      .where(and(eq(users.id, target.id), eq(users.role, 'staff_presensi'), isNull(users.deletedAt)));

    await tx.insert(auditEvents).values({
      actorUserId: null,
      authorityScope: 'system_cli',
      action: 'staff_password_reset_cli',
      entityType: 'user',
      entityId: String(target.id),
      requestId: crypto.randomUUID(),
      safeChanges: {
        resetOn: jakartaToday(),
      },
    });
  });

  const revokedSessions = await revokeUserExpressSessions(target.id);
  return {
    id: String(target.id),
    user_name: target.userName,
    email: target.email,
    revokedSessions,
  };
}
