import crypto from 'node:crypto';
import { and, desc, eq, gt, gte, isNull, sql } from 'drizzle-orm';
import { logActivity, logServerError } from '../adapters/activityLogger.js';
import { sendPasswordResetOtpEmail } from '../adapters/emailSender.js';
import { sessionConfig } from '../config/session.js';
import { db } from '../db/client.js';
import {
  accountTokensInSigmaPresensi as accountTokens,
  pesertaInSigmaPresensi as peserta,
  usersInSigmaPresensi as users,
} from '../db/schema/schema.js';
import { DEFAULT_ACCOUNT_PASSWORD, jakartaToday } from './accountCredentials.js';
import { hashPassword, verifyPassword } from './password.js';
import { revokeUserExpressSessions } from './StaffAccountAdmin.service.js';

const PURPOSE_OTP = 'password_reset_otp';
const PURPOSE_GRANT = 'password_reset_grant';
const OTP_RESEND_COOLDOWN_SECONDS = 60;
const GRANT_TTL_SECONDS = 600;
const MAX_OTP_ATTEMPTS = 5;

function getOtpTtlSeconds(): number {
  const configured = Number(process.env.PASSWORD_RESET_OTP_TTL_SECONDS ?? 300);
  if (!Number.isFinite(configured)) return 300;
  return Math.max(60, Math.min(900, Math.floor(configured)));
}

function getHmacKey(): Buffer {
  const baseSecret = (process.env.PASSWORD_RESET_HMAC_SECRET ?? '').trim() || sessionConfig.secret;
  return crypto
    .createHmac('sha256', baseSecret)
    .update('sigma:password-reset-hmac-key:v1')
    .digest();
}

function computeOtpHash(userId: number, otp: string, expiresEpochSeconds: number): string {
  return crypto
    .createHmac('sha256', getHmacKey())
    .update(`${PURPOSE_OTP}:${userId}:${otp}:${expiresEpochSeconds}`)
    .digest('hex');
}

function computeGrantHash(resetToken: string): string {
  return crypto
    .createHmac('sha256', getHmacKey())
    .update(`${PURPOSE_GRANT}:${resetToken}`)
    .digest('hex');
}

function constantTimeHexEqual(leftHex: string, rightHex: string): boolean {
  if (leftHex.length !== rightHex.length) return false;
  const leftBuf = Buffer.from(leftHex, 'hex');
  const rightBuf = Buffer.from(rightHex, 'hex');
  if (leftBuf.length !== rightBuf.length) return false;
  return crypto.timingSafeEqual(leftBuf, rightBuf);
}

/** Retained as a no-op for test compatibility now that attempt counts live in PostgreSQL. */
export function clearOtpAttemptCacheForTests(): void {
  // No-op: failed attempts are stored persistently on account_tokens.failed_attempts.
}

async function findEligiblePesertaByEmail(rawEmail: string): Promise<{
  id: number;
  email: string;
  displayName: string;
} | null> {
  const normalized = rawEmail.trim().toLowerCase();
  if (!normalized) return null;

  const today = jakartaToday();
  const rows = await db
    .select({
      id: users.id,
      email: users.email,
      userName: users.userName,
      namaAkun: users.namaAkun,
      namaLengkap: peserta.namaLengkap,
    })
    .from(users)
    .innerJoin(peserta, and(eq(peserta.userId, users.id), isNull(peserta.deletedAt)))
    .where(and(
      sql`lower(${users.email}) = ${normalized}`,
      eq(users.role, 'peserta'),
      eq(users.status, 'active'),
      isNull(users.deletedAt),
      gte(peserta.selesaiPrakerin, today),
    ))
    .limit(1);

  const row = rows[0];
  if (!row) return null;

  return {
    id: row.id,
    email: row.email,
    displayName: row.namaLengkap || row.namaAkun || row.userName,
  };
}

export type RequestResetOtpResult = {
  cooldownSeconds: number;
  expiresInSeconds: number;
};

/**
 * Issues a single-use 6-digit OTP for active `peserta` accounts and sends it via email.
 * Privileged `staff_presensi` accounts are excluded (CLI-only recovery per BACK-END.md).
 * Always succeeds with uniform metadata to prevent email/role enumeration.
 */
export async function requestPasswordResetOtp(rawEmail: string): Promise<RequestResetOtpResult> {
  const otpTtlSeconds = getOtpTtlSeconds();
  const account = await findEligiblePesertaByEmail(rawEmail);

  if (!account) {
    return { cooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS, expiresInSeconds: otpTtlSeconds };
  }

  // Enforce per-user resend cooldown silently so spammers cannot email-bomb an address.
  const latestRows = await db
    .select({
      id: accountTokens.id,
      createdAt: accountTokens.createdAt,
      expiresAt: accountTokens.expiresAt,
    })
    .from(accountTokens)
    .where(and(
      eq(accountTokens.userId, account.id),
      eq(accountTokens.purpose, PURPOSE_OTP),
      isNull(accountTokens.consumedAt),
      isNull(accountTokens.revokedAt),
      gt(accountTokens.expiresAt, sql`CURRENT_TIMESTAMP(6)`),
    ))
    .orderBy(desc(accountTokens.createdAt))
    .limit(1);

  const latest = latestRows[0];
  if (latest) {
    const elapsedSec = (Date.now() - new Date(latest.createdAt).getTime()) / 1000;
    if (elapsedSec < OTP_RESEND_COOLDOWN_SECONDS) {
      // Return uniform cooldownSeconds to prevent email/role enumeration via decrementing timers.
      return {
        cooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
        expiresInSeconds: otpTtlSeconds,
      };
    }
  }

  const otp = crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
  const nowSec = Math.floor(Date.now() / 1000);
  const expiresEpochSeconds = nowSec + otpTtlSeconds;
  const expiresAtIso = new Date(expiresEpochSeconds * 1000).toISOString();
  const tokenHash = computeOtpHash(account.id, otp, expiresEpochSeconds);

  const insertedTokenId = await db.transaction(async (tx) => {
    await tx
      .update(accountTokens)
      .set({ revokedAt: sql`CURRENT_TIMESTAMP(6)` })
      .where(and(
        eq(accountTokens.userId, account.id),
        sql`${accountTokens.purpose} IN (${PURPOSE_OTP}, ${PURPOSE_GRANT})`,
        isNull(accountTokens.consumedAt),
        isNull(accountTokens.revokedAt),
      ));

    const inserted = await tx
      .insert(accountTokens)
      .values({
        userId: account.id,
        issuedBy: account.id,
        tokenHash,
        purpose: PURPOSE_OTP,
        expiresAt: expiresAtIso,
      })
      .returning({ id: accountTokens.id });

    return inserted[0]?.id ?? null;
  });

  try {
    await sendPasswordResetOtpEmail({
      to: account.email,
      recipientName: account.displayName,
      otp,
      expiresMinutes: Math.max(1, Math.round(otpTtlSeconds / 60)),
    });
  } catch (error) {
    if (insertedTokenId !== null) {
      await db
        .update(accountTokens)
        .set({ revokedAt: sql`CURRENT_TIMESTAMP(6)` })
        .where(eq(accountTokens.id, insertedTokenId));
    }
    logServerError(error, { scope: 'password_reset_email', actorUserId: account.id });
    throw Object.assign(new Error('Gagal mengirim email kode OTP. Periksa konfigurasi email atau coba lagi nanti.'), {
      code: 'EMAIL_DELIVERY_FAILED',
    });
  }

  logActivity({
    actorUserId: account.id,
    authorityScope: 'auth_recovery',
    action: 'password_reset_otp_sent',
    entityType: 'user',
    entityId: String(account.id),
    safeChanges: { purpose: PURPOSE_OTP, expiresInSeconds: otpTtlSeconds },
  });

  return { cooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS, expiresInSeconds: otpTtlSeconds };
}

export type VerifyResetOtpResult = {
  resetToken: string;
  expiresInSeconds: number;
};

/**
 * Verifies the active 6-digit OTP in constant time, enforces max attempt lockout,
 * atomically consumes the OTP, and issues a short-lived cryptographic reset grant token.
 */
export async function verifyPasswordResetOtp(rawEmail: string, rawOtp: string): Promise<VerifyResetOtpResult> {
  const account = await findEligiblePesertaByEmail(rawEmail);
  const invalidError = Object.assign(new Error('Kode OTP tidak valid atau sudah kedaluwarsa.'), {
    code: 'OTP_INVALID_OR_EXPIRED',
  });

  if (!account) {
    throw invalidError;
  }

  const activeRows = await db
    .select({
      id: accountTokens.id,
      tokenHash: accountTokens.tokenHash,
      expiresAt: accountTokens.expiresAt,
    })
    .from(accountTokens)
    .where(and(
      eq(accountTokens.userId, account.id),
      eq(accountTokens.purpose, PURPOSE_OTP),
      isNull(accountTokens.consumedAt),
      isNull(accountTokens.revokedAt),
      gt(accountTokens.expiresAt, sql`CURRENT_TIMESTAMP(6)`),
    ))
    .orderBy(desc(accountTokens.createdAt))
    .limit(1);

  const activeOtp = activeRows[0];
  if (!activeOtp) {
    throw invalidError;
  }

  const expiresEpochSeconds = Math.floor(new Date(activeOtp.expiresAt).getTime() / 1000);
  const candidateHash = computeOtpHash(account.id, rawOtp.trim(), expiresEpochSeconds);
  const matches = constantTimeHexEqual(activeOtp.tokenHash, candidateHash);

  if (!matches) {
    const updatedAttempt = await db
      .update(accountTokens)
      .set({
        failedAttempts: sql`${accountTokens.failedAttempts} + 1`,
        revokedAt: sql`CASE WHEN ${accountTokens.failedAttempts} + 1 >= ${MAX_OTP_ATTEMPTS} THEN CURRENT_TIMESTAMP(6) ELSE ${accountTokens.revokedAt} END`,
      })
      .where(and(
        eq(accountTokens.id, activeOtp.id),
        isNull(accountTokens.consumedAt),
        isNull(accountTokens.revokedAt),
      ))
      .returning({ failedAttempts: accountTokens.failedAttempts });

    const nextAttempts = updatedAttempt[0]?.failedAttempts ?? MAX_OTP_ATTEMPTS;

    if (nextAttempts >= MAX_OTP_ATTEMPTS) {
      logActivity({
        actorUserId: account.id,
        authorityScope: 'auth_recovery',
        action: 'password_reset_otp_locked',
        entityType: 'user',
        entityId: String(account.id),
        safeChanges: { maxAttempts: MAX_OTP_ATTEMPTS },
      });

      throw Object.assign(new Error('Terlalu banyak percobaan OTP salah. Silakan kirim ulang kode OTP baru.'), {
        code: 'OTP_ATTEMPTS_EXCEEDED',
      });
    }

    throw invalidError;
  }

  const resetToken = crypto.randomBytes(32).toString('hex');
  const grantHash = computeGrantHash(resetToken);
  const grantExpiresAtIso = new Date(Date.now() + GRANT_TTL_SECONDS * 1000).toISOString();

  const granted = await db.transaction(async (tx) => {
    const consumed = await tx
      .update(accountTokens)
      .set({ consumedAt: sql`CURRENT_TIMESTAMP(6)` })
      .where(and(
        eq(accountTokens.id, activeOtp.id),
        isNull(accountTokens.consumedAt),
        isNull(accountTokens.revokedAt),
        gt(accountTokens.expiresAt, sql`CURRENT_TIMESTAMP(6)`),
      ))
      .returning({ id: accountTokens.id });

    if (!consumed[0]) return false;

    await tx
      .update(accountTokens)
      .set({ revokedAt: sql`CURRENT_TIMESTAMP(6)` })
      .where(and(
        eq(accountTokens.userId, account.id),
        eq(accountTokens.purpose, PURPOSE_GRANT),
        isNull(accountTokens.consumedAt),
        isNull(accountTokens.revokedAt),
      ));

    await tx.insert(accountTokens).values({
      userId: account.id,
      issuedBy: account.id,
      tokenHash: grantHash,
      purpose: PURPOSE_GRANT,
      expiresAt: grantExpiresAtIso,
    });

    return true;
  });

  if (!granted) {
    throw invalidError;
  }

  logActivity({
    actorUserId: account.id,
    authorityScope: 'auth_recovery',
    action: 'password_reset_otp_verified',
    entityType: 'user',
    entityId: String(account.id),
    safeChanges: { grantExpiresInSeconds: GRANT_TTL_SECONDS },
  });

  return { resetToken, expiresInSeconds: GRANT_TTL_SECONDS };
}

/**
 * Consumes a valid reset grant token, updates the user's password with Argon2id,
 * revokes all active tokens and Express sessions across all devices, and logs the event.
 */
export async function confirmPasswordReset(input: {
  resetToken: string;
  newPassword: string;
}): Promise<{ reset: true }> {
  if (input.newPassword === DEFAULT_ACCOUNT_PASSWORD) {
    throw Object.assign(new Error('Password baru tidak boleh sama dengan password default sistem.'), {
      code: 'WEAK_PASSWORD',
    });
  }

  const grantHash = computeGrantHash(input.resetToken.trim());
  const nextPasswordHash = await hashPassword(input.newPassword);

  const userId = await db.transaction(async (tx) => {
    const consumedGrant = await tx
      .update(accountTokens)
      .set({ consumedAt: sql`CURRENT_TIMESTAMP(6)` })
      .where(and(
        eq(accountTokens.tokenHash, grantHash),
        eq(accountTokens.purpose, PURPOSE_GRANT),
        isNull(accountTokens.consumedAt),
        isNull(accountTokens.revokedAt),
        gt(accountTokens.expiresAt, sql`CURRENT_TIMESTAMP(6)`),
      ))
      .returning({ userId: accountTokens.userId });

    const grantRow = consumedGrant[0];
    if (!grantRow) {
      throw Object.assign(new Error('Sesi reset password tidak valid atau sudah kedaluwarsa. Minta kode OTP baru.'), {
        code: 'RESET_TOKEN_INVALID',
      });
    }

    const userRows = await tx
      .select({
        id: users.id,
        passwordHash: users.passwordHash,
      })
      .from(users)
      .where(and(
        eq(users.id, grantRow.userId),
        eq(users.role, 'peserta'),
        eq(users.status, 'active'),
        isNull(users.deletedAt),
      ))
      .limit(1);

    const userRow = userRows[0];
    if (!userRow) {
      throw Object.assign(new Error('Akun peserta aktif tidak ditemukan.'), {
        code: 'RESET_TOKEN_INVALID',
      });
    }

    if (userRow.passwordHash && (await verifyPassword(userRow.passwordHash, input.newPassword))) {
      throw Object.assign(new Error('Password baru harus berbeda dari password sebelumnya.'), {
        code: 'SAME_PASSWORD',
      });
    }

    await tx
      .update(users)
      .set({
        passwordHash: nextPasswordHash,
        updatedAt: sql`CURRENT_TIMESTAMP(6)`,
      })
      .where(eq(users.id, userRow.id));

    await tx
      .update(accountTokens)
      .set({ revokedAt: sql`CURRENT_TIMESTAMP(6)` })
      .where(and(
        eq(accountTokens.userId, userRow.id),
        isNull(accountTokens.consumedAt),
        isNull(accountTokens.revokedAt),
      ));

    return userRow.id;
  });

  await revokeUserExpressSessions(userId);

  logActivity({
    actorUserId: userId,
    authorityScope: 'auth_recovery',
    action: 'password_reset_completed',
    entityType: 'user',
    entityId: String(userId),
    safeChanges: { sessionsRevoked: true },
  });

  return { reset: true };
}
