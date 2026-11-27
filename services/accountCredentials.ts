import { sql } from 'drizzle-orm';
import type { db } from '../db/client.js';
import { usersInSigmaPresensi as users } from '../db/schema/schema.js';

export const DEFAULT_ACCOUNT_PASSWORD = 'prakerin@vt.net';

export type AccountQueryDb = Pick<typeof db, 'select'>;

export function jakartaToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
}

export function normalizeUsernameBase(name: string, fallback = 'user'): string {
  const base = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 120);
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
