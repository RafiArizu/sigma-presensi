import { afterAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { pool } from '../config/database.js';
import { db } from '../db/client.js';
import {
  pesertaInSigmaPresensi as peserta,
  placementsInSigmaPresensi as placements,
  usersInSigmaPresensi as users,
} from '../db/schema/schema.js';
import {
  generateUniqueUsername,
  jakartaToday,
  normalizeUsernameBase,
  type AccountQueryDb,
} from '../services/accountCredentials.js';
import { createStaffParticipant } from '../services/StaffParticipant.service.js';

describe('Account credentials username normalization', () => {
  it('takes only first and last words of the account name', () => {
    expect(normalizeUsernameBase('Muh Khafid Hidayatzy')).toBe('muh_hidayatzy');
    expect(normalizeUsernameBase('Naufal Fauzan Mustofa')).toBe('naufal_mustofa');
    expect(normalizeUsernameBase('Atta Halilintar')).toBe('atta_halilintar');
    expect(normalizeUsernameBase('Rafi')).toBe('rafi');
    expect(normalizeUsernameBase('  Ádám   Budi   Santósó!  ')).toBe('adam_santoso');
    expect(normalizeUsernameBase('---', 'peserta')).toBe('peserta');
  });

  it('keeps YYYYMMDD date suffix and increments suffix on collision', async () => {
    const emptyDb = {
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => [],
          }),
        }),
      }),
    } as unknown as AccountQueryDb;

    await expect(
      generateUniqueUsername(emptyDb, 'Muh Khafid Hidayatzy', '2026-11-30', 'peserta'),
    ).resolves.toBe('muh_hidayatzy_20261130');

    let calls = 0;
    const collidingDb = {
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => {
              calls += 1;
              return calls === 1 ? [{ id: 1 }] : [];
            },
          }),
        }),
      }),
    } as unknown as AccountQueryDb;

    await expect(
      generateUniqueUsername(collidingDb, 'Muh Khafid Hidayatzy', '2026-11-30', 'peserta'),
    ).resolves.toBe('muh_hidayatzy_20261130_2');
  });

  it('uses first+last name and account creation date (jakartaToday) when creating participant', async () => {
    const staffRow = await db.select({ id: users.id }).from(users).where(eq(users.role, 'staff_presensi')).limit(1);
    if (!staffRow[0]) return;
    const staffId = String(staffRow[0].id);

    let createdPlacementId: string | null = null;
    let createdUserId: number | null = null;

    try {
      const created = await createStaffParticipant(staffId, {
        name: 'Budi Santoso Pratama',
        email: `budi.pratama.${Date.now()}@example.com`,
        phone: '081299887766',
        institutionType: 'Sekolah',
        institutionName: 'SMK Test Username',
        programType: 'PKL',
        startDate: '2025-01-10',
        endDate: '2027-01-10',
      });
      expect(created).not.toBeNull();
      createdPlacementId = created!.placement_id;
      createdUserId = Number(created!.participant_user_id);

      const expectedDateDigits = jakartaToday().replaceAll('-', '');
      expect(created!.user_name).toMatch(new RegExp(`^budi_pratama_${expectedDateDigits}(_\\d+)?$`));
    } finally {
      if (createdPlacementId) {
        await db.delete(placements).where(eq(placements.id, BigInt(createdPlacementId)));
      }
      if (createdUserId) {
        await db.delete(peserta).where(eq(peserta.userId, createdUserId));
        await db.delete(users).where(eq(users.id, createdUserId));
      }
    }
  });
});

afterAll(async () => {
  await pool.end();
});
