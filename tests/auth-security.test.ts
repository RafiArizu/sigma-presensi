import fs from 'node:fs/promises';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { inArray } from 'drizzle-orm';
import { flushActivityLogs, getActivityLogFilePath, logActivity } from '../adapters/activityLogger.js';
import { setEmailSenderForTests, type SendEmailInput } from '../adapters/emailSender.js';
import { pool } from '../config/database.js';
import { db } from '../db/client.js';
import {
  accountTokensInSigmaPresensi as accountTokens,
  pesertaInSigmaPresensi as peserta,
  placementsInSigmaPresensi as placements,
  usersInSigmaPresensi as users,
} from '../db/schema/schema.js';
import { loginController } from '../controllers/auth/Login.controller.js';
import { logoutController } from '../controllers/auth/Logout.controller.js';
import { requireRole } from '../middlewares/auth.middleware.js';
import { hashPassword, verifyPasswordConstantTime } from '../services/password.js';
import { requestPasswordResetOtp } from '../services/PasswordReset.service.js';
import { createStaffAccountViaCli, resetStaffPasswordViaCli } from '../services/StaffAccountAdmin.service.js';
import { updateStaffParticipant } from '../services/StaffParticipant.service.js';

function createMockRes() {
  let statusCode = 200;
  let payload: unknown = null;
  let clearedCookie: string | null = null;
  return {
    get statusCode() {
      return statusCode;
    },
    get payload() {
      return payload;
    },
    get clearedCookie() {
      return clearedCookie;
    },
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(data: unknown) {
      payload = data;
      return this;
    },
    send(data?: unknown) {
      payload = data ?? null;
      return this;
    },
    clearCookie(name: string) {
      clearedCookie = name;
      return this;
    },
  };
}

describe('Auth security hardening regressions', () => {
  const createdUserIds: number[] = [];
  const createdPlacementIds: bigint[] = [];
  const createdExpressSids: string[] = [];
  const sentEmails: SendEmailInput[] = [];

  beforeEach(() => {
    sentEmails.length = 0;
    setEmailSenderForTests(async (input) => {
      sentEmails.push(input);
      return { mode: 'test', messageId: `sec-${sentEmails.length}` };
    });
  });

  afterAll(async () => {
    setEmailSenderForTests(null);
    if (createdExpressSids.length > 0) {
      await pool.query('DELETE FROM public.express_sessions WHERE sid = ANY($1::varchar[])', [createdExpressSids]);
    }
    if (createdPlacementIds.length > 0) {
      await db.delete(placements).where(inArray(placements.id, createdPlacementIds));
    }
    if (createdUserIds.length > 0) {
      await db.delete(accountTokens).where(inArray(accountTokens.userId, createdUserIds));
      await db.delete(peserta).where(inArray(peserta.userId, createdUserIds));
      await db.delete(users).where(inArray(users.id, createdUserIds));
    }
    await pool.end();
  });

  it('blocks ended peserta sessions in requireRole and rejects password reset OTP for ended peserta', async () => {
    const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    const email = `ended.peserta.${suffix}@example.com`;
    const [inserted] = await db
      .insert(users)
      .values({
        email,
        userName: `ended_peserta_${suffix}`,
        namaAkun: 'Peserta Sudah Selesai',
        passwordHash: await hashPassword('StrongPass1!'),
        role: 'peserta',
        status: 'active',
      })
      .returning({ id: users.id });

    const userId = inserted!.id;
    createdUserIds.push(userId);

    await db.insert(peserta).values({
      userId,
      namaLengkap: 'Peserta Sudah Selesai',
      noTelp: '+6281234567801',
      jenisInstitutPendidikan: 'Sekolah',
      namaInstitutPendidikan: 'SMK Uji',
      jenisPrakerin: 'PKL',
      mulaiPrakerin: '2025-01-01',
      selesaiPrakerin: '2025-06-30',
    });

    // 1. requireRole('peserta') must reject and destroy the session for ended peserta
    let destroyed = false;
    let nextCalled = false;
    const req = {
      session: {
        userId: String(userId),
        role: 'peserta',
        destroy(cb: () => void) {
          destroyed = true;
          cb();
        },
      },
    };
    const res = createMockRes();
    await requireRole('peserta')(req as never, res as never, () => {
      nextCalled = true;
    });

    expect(nextCalled).toBe(false);
    expect(destroyed).toBe(true);
    expect(res.statusCode).toBe(401);
    expect((res.payload as { code?: string }).code).toBe('SESSION_INVALID');

    // 2. Forgot-password OTP must silently refuse ended peserta without sending email
    const otpRes = await requestPasswordResetOtp(email);
    expect(otpRes.cooldownSeconds).toBe(60);
    expect(sentEmails).toHaveLength(0);
  });

  it('revokes active Express sessions immediately when Staff shortens a participant end date into Selesai', async () => {
    const staffRow = await pool.query<{ id: string }>(
      "SELECT id::text AS id FROM sigma_presensi.users WHERE role = 'staff_presensi' AND deleted_at IS NULL LIMIT 1",
    );
    const staffId = staffRow.rows[0]?.id;
    if (!staffId) return;

    const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    const [inserted] = await db
      .insert(users)
      .values({
        email: `revoke.period.${suffix}@example.com`,
        userName: `revoke_period_${suffix}`,
        namaAkun: 'Peserta Revoke',
        passwordHash: await hashPassword('StrongPass1!'),
        role: 'peserta',
        status: 'active',
      })
      .returning({ id: users.id });
    const userId = inserted!.id;
    createdUserIds.push(userId);

    await db.insert(peserta).values({
      userId,
      namaLengkap: 'Peserta Revoke',
      noTelp: '+6281234567802',
      jenisInstitutPendidikan: 'Sekolah',
      namaInstitutPendidikan: 'SMK Uji',
      jenisPrakerin: 'PKL',
      mulaiPrakerin: '2025-01-01',
      selesaiPrakerin: '2026-12-31',
    });

    const [placement] = await db
      .insert(placements)
      .values({
        participantUserId: userId,
        staffUserId: Number(staffId),
        status: 'Aktif',
      })
      .returning({ id: placements.id });
    createdPlacementIds.push(placement!.id);

    const sid = `test-period-revoke-${suffix}`;
    createdExpressSids.push(sid);
    await pool.query(
      `INSERT INTO public.express_sessions (sid, sess, expire)
       VALUES ($1, $2::json, CURRENT_TIMESTAMP + INTERVAL '1 hour')`,
      [sid, JSON.stringify({ userId: String(userId), role: 'peserta' })],
    );

    await updateStaffParticipant(staffId, String(placement!.id), {
      endDate: '2025-12-31',
    });

    const remaining = await pool.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM public.express_sessions WHERE sid = $1',
      [sid],
    );
    expect(Number(remaining.rows[0]?.count ?? 0)).toBe(0);
  });

  it('logs failed login, successful login, and logout events while redacting sensitive tokens', async () => {
    const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    const email = `audit.auth.${suffix}@example.com`;
    const password = 'ValidLogin9!';
    const [inserted] = await db
      .insert(users)
      .values({
        email,
        userName: `audit_auth_${suffix}`,
        namaAkun: 'Peserta Audit Login',
        passwordHash: await hashPassword(password),
        role: 'peserta',
        status: 'active',
      })
      .returning({ id: users.id });
    const userId = inserted!.id;
    createdUserIds.push(userId);

    await db.insert(peserta).values({
      userId,
      namaLengkap: 'Peserta Audit Login',
      noTelp: '+6281234567803',
      jenisInstitutPendidikan: 'Sekolah',
      namaInstitutPendidikan: 'SMK Uji',
      jenisPrakerin: 'PKL',
      mulaiPrakerin: '2026-01-01',
      selesaiPrakerin: '2026-12-31',
    });

    // Constant-time password check returns false for null hash without throwing
    expect(await verifyPasswordConstantTime(null, 'anything')).toBe(false);

    // Failed login
    const failRes = createMockRes();
    await loginController.login(
      { body: { identifier: email, password: 'WrongPassword1!' }, session: {} } as never,
      failRes as never,
      (() => undefined) as never,
    );
    expect(failRes.statusCode).toBe(401);

    // Successful login
    const sessionState: Record<string, unknown> = {
      regenerate(cb: (err?: unknown) => void) {
        cb();
      },
      destroy(cb: (err?: unknown) => void) {
        cb();
      },
    };
    const okRes = createMockRes();
    await loginController.login(
      { body: { identifier: email, password }, session: sessionState } as never,
      okRes as never,
      (() => undefined) as never,
    );
    expect(okRes.statusCode).toBe(200);
    expect(sessionState.userId).toBe(String(userId));

    // Logout
    const logoutRes = createMockRes();
    await logoutController.logout(
      { session: sessionState } as never,
      logoutRes as never,
      (() => undefined) as never,
    );
    expect(logoutRes.statusCode).toBe(204);

    // Explicit redaction verification for otp/resetToken/challengeToken
    logActivity({
      actorUserId: userId,
      authorityScope: 'auth',
      action: 'redaction_check',
      entityType: 'user',
      entityId: String(userId),
      safeChanges: {
        otp: '987654',
        resetToken: 'secret-reset-grant-token',
        challengeToken: 'secret-quick-challenge',
      },
    });

    await flushActivityLogs();
    const rawLog = await fs.readFile(getActivityLogFilePath('audit'), 'utf8');
    const entries = rawLog
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as { action?: string; entityId?: string; safeChanges?: Record<string, unknown> })
      .filter((entry) => entry.entityId === String(userId));

    expect(entries.map((entry) => entry.action)).toEqual(
      expect.arrayContaining(['auth_login_failed', 'auth_login_succeeded', 'auth_logout', 'redaction_check']),
    );
    const redactionEntry = entries.find((entry) => entry.action === 'redaction_check');
    expect(redactionEntry?.safeChanges).toEqual({
      otp: '[REDACTED]',
      resetToken: '[REDACTED]',
      challengeToken: '[REDACTED]',
    });
    expect(rawLog).not.toContain('ValidLogin9!');
    expect(rawLog).not.toContain('WrongPassword1!');
    expect(rawLog).not.toContain('987654');
    expect(rawLog).not.toContain('secret-reset-grant-token');
    expect(rawLog).not.toContain('secret-quick-challenge');
  });

  it('enforces digit + symbol password complexity for CLI staff account management', async () => {
    await expect(
      createStaffAccountViaCli({
        name: 'Weak Password Staff',
        email: `weak.staff.${Date.now()}@example.com`,
        password: 'passwordtanpasimbol',
      }),
    ).rejects.toMatchObject({ code: 'INVALID_STAFF_INPUT' });

    await expect(
      resetStaffPasswordViaCli({
        identifier: 'nonexistent@example.com',
        newPassword: 'onlylettersand123',
      }),
    ).rejects.toMatchObject({ code: 'INVALID_PASSWORD' });
  });
});
