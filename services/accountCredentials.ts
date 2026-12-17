import { sql } from 'drizzle-orm';
import type { db } from '../db/client.js';
import { usersInSigmaPresensi as users } from '../db/schema/schema.js';

export const DEFAULT_ACCOUNT_PASSWORD = 'prakerin@vt.net';

export type AccountQueryDb = Pick<typeof db, 'select'>;

export function validateAccountName(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.length < 2 || trimmed.length > 150) {
    throw Object.assign(new Error('INVALID_ACCOUNT_NAME'), {
      code: 'INVALID_ACCOUNT_NAME',
      message: 'Nama akun minimal 2 karakter dan maksimal 150 karakter.',
    });
  }
  return trimmed;
}

export function jakartaToday(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(date);
}

export function normalizeUsernameBase(name: string, fallback = 'user'): string {
  const words = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (words.length === 0) return fallback;

  const first = words[0];
  const last = words[words.length - 1];
  const base = (words.length === 1 ? first : `${first}_${last}`)
    .slice(0, 120)
    .replace(/_+$/g, '');
  return base || fallback;
}

export async function generateUniqueUsername(
  queryDb: AccountQueryDb,
  name: string,
  dateString = jakartaToday(),
  fallback = 'user',
): Promise<string> {
  const base = `${normalizeUsernameBase(name, fallback)}_${dateString.replaceAll('-', '')}`;
  for (let suffix = 0; suffix < 1000; suffix += 1) {
    const candidate = suffix === 0 ? base : `${base}_${suffix + 1}`;
    const result = await queryDb
      .select({ id: users.id })
      .from(users)
      .where(sql`lower(${users.userName}) = lower(${candidate})`)
      .limit(1);
    if (!result[0]) return candidate;
  }
  throw new Error('USERNAME_UNAVAILABLE');
}
