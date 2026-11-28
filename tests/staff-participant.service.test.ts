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
  createStaffParticipant,
  findStaffParticipant,
  listStaffParticipants,
  removeStaffParticipant,
  updateStaffParticipant,
} from '../services/StaffParticipant.service.js';

describe('staff participant service smoke tests', () => {
  it('lists participants and handles missing placement ids safely', async () => {
    const participants = await listStaffParticipants('1');
    expect(Array.isArray(participants)).toBe(true);
    await expect(findStaffParticipant('1', '999999999')).resolves.toBeNull();
    await expect(updateStaffParticipant('1', '999999999', {
      name: 'Tidak Ada', email: '', phone: '081234567890', institutionType: 'Sekolah', institutionName: 'SMK Sigma', programType: 'PKL', startDate: '2026-11-01', endDate: '2026-12-01',
    })).resolves.toBeNull();
    await expect(removeStaffParticipant('1', '999999999')).resolves.toBe(false);
  });

  it('normalizes phone on create/update and preserves phone on partial PATCH when omitted', async () => {
    const staffRow = await db.select({ id: users.id }).from(users).where(eq(users.role, 'staff_presensi')).limit(1);
    const staffId = String(staffRow[0]?.id ?? '1');
    let createdPlacementId: string | null = null;
    let createdUserId: number | null = null;

    try {
      await expect(createStaffParticipant(staffId, {
        name: 'Phone Reject Test',
        email: '',
        phone: '+620858823450921',
        institutionType: 'Sekolah',
        institutionName: 'SMK Test',
        programType: 'PKL',
        startDate: '2026-11-01',
        endDate: '2026-11-30',
      })).rejects.toMatchObject({ code: 'INVALID_PHONE_NUMBER' });

      const created = await createStaffParticipant(staffId, {
        name: 'Phone Normalization Test',
        email: '',
        phone: '0858-8234-50921',
        institutionType: 'Sekolah',
        institutionName: 'SMK Test',
        programType: 'PKL',
        startDate: '2026-11-01',
        endDate: '2026-11-30',
      });
      expect(created).not.toBeNull();
      expect(created?.phone).toBe('+62858823450921');
      expect(typeof created?.created_at).toBe('string');
      expect(Number.isNaN(Date.parse(created!.created_at))).toBe(false);
      createdPlacementId = created!.placement_id;
      createdUserId = Number(created!.participant_user_id);

      const patchedWithoutPhone = await updateStaffParticipant(staffId, createdPlacementId, {
        name: 'Phone Preserved Test',
      });
      expect(patchedWithoutPhone?.participant_name).toBe('Phone Preserved Test');
      expect(patchedWithoutPhone?.phone).toBe('+62858823450921');

      const updatedWithNewPhone = await updateStaffParticipant(staffId, createdPlacementId, {
        phone: '6281234567890',
      });
      expect(updatedWithNewPhone?.phone).toBe('+6281234567890');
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

afterAll(async () => { await pool.end(); });
