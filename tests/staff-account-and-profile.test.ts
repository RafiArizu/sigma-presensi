import { afterAll, describe, expect, it } from 'vitest';
import { inArray } from 'drizzle-orm';
import { pool } from '../config/database.js';
import { db } from '../db/client.js';
import {
  auditEventsInSigmaPresensi as auditEvents,
  usersInSigmaPresensi as users,
} from '../db/schema/schema.js';
import {
  staffPasswordChangeController,
  staffProfileUpdateController,
} from '../controllers/staff/StaffProfile.controller.js';
import { verifyPassword } from '../services/password.js';
import {
  createStaffAccountViaCli,
  listStaffAccounts,
  resetStaffPasswordViaCli,
  setStaffAccountStatusViaCli,
} from '../services/StaffAccountAdmin.service.js';
import {
  changeStaffPassword,
  getStaffProfile,
  updateStaffProfile,
} from '../services/StaffProfile.service.js';

function createMockResponse() {
  const res = {
    statusCode: 200,
    payload: null as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(data: unknown) {
      this.payload = data;
      return this;
    },
  };
  return res;
}

describe('Staff CLI management & self-service profile/password', () => {
  const createdStaffIds: number[] = [];
  const createdSessionIds: string[] = [];

  afterAll(async () => {
    if (createdSessionIds.length > 0) {
      await pool.query('DELETE FROM public.express_sessions WHERE sid = ANY($1::text[])', [createdSessionIds]);
    }
    if (createdStaffIds.length > 0) {
      await db.delete(auditEvents).where(inArray(auditEvents.entityId, createdStaffIds.map(String)));
      await db.delete(users).where(inArray(users.id, createdStaffIds));
    }
    await pool.end();
  });

  it('rejects invalid staff profile and mismatched password inputs in controllers', async () => {
    const profileReq = {
      session: { userId: '1' },
      body: { accountName: 'A', phone: '08123456789' },
    } as never;
    const profileRes = createMockResponse();
    await staffProfileUpdateController(profileReq, profileRes as never, (() => undefined) as never);
    expect(profileRes.statusCode).toBe(400);
    expect((profileRes.payload as { code: string }).code).toBe('INVALID_STAFF_PROFILE_INPUT');

    const pwReq = {
      session: { userId: '1' },
      sessionID: 'sid-1',
      body: { currentPassword: 'oldpassword1', newPassword: 'newpassword1', confirmPassword: 'differentpassword' },
    } as never;
    const pwRes = createMockResponse();
    await staffPasswordChangeController(pwReq, pwRes as never, (() => undefined) as never);
    expect(pwRes.statusCode).toBe(400);
    expect((pwRes.payload as { code: string }).code).toBe('INVALID_PASSWORD_INPUT');
  });

  it('manages staff accounts via CLI service, updates self-service profile, and revokes sessions on password change/deactivation', async () => {
    const uniqueEmail = `staff.cli.${Date.now()}@example.com`;
    const initialPassword = 'StaffInitialPass1!';
    const created = await createStaffAccountViaCli({
      name: 'Staff CLI Test',
      email: uniqueEmail,
      phone: '081234567890',
      password: initialPassword,
    });
    const staffId = Number(created.id);
    createdStaffIds.push(staffId);

    expect(created.email).toBe(uniqueEmail);
    expect(created.no_telp).toBe('+6281234567890');
    expect(created.status).toBe('active');

    const listed = await listStaffAccounts();
    expect(listed.some((item) => item.id === created.id)).toBe(true);

    // Insert two persisted sessions for this staff user to verify selective & full revocation.
    const currentSid = `test-staff-keep-${Date.now()}`;
    const otherSid = `test-staff-revoke-${Date.now()}`;
    createdSessionIds.push(currentSid, otherSid);
    await pool.query(
      `INSERT INTO public.express_sessions (sid, sess, expire) VALUES ($1, $2::json, NOW() + interval '1 hour'), ($3, $4::json, NOW() + interval '1 hour')`,
      [
        currentSid,
        JSON.stringify({ cookie: {}, userId: created.id, role: 'staff_presensi' }),
        otherSid,
        JSON.stringify({ cookie: {}, userId: created.id, role: 'staff_presensi' }),
      ],
    );

    const profileBefore = await getStaffProfile(staffId);
    expect(profileBefore?.account_name).toBe('Staff CLI Test');

    const updatedProfile = await updateStaffProfile({
      staffUserId: staffId,
      accountName: 'Staff CLI Updated',
      phone: '+6289988776655',
    });
    expect(updatedProfile?.account_name).toBe('Staff CLI Updated');
    expect(updatedProfile?.no_telp).toBe('+6289988776655');

    await expect(changeStaffPassword({
      staffUserId: staffId,
      currentPassword: 'WrongPassword1!',
      newPassword: 'NewStaffPass2!',
      currentSessionId: currentSid,
    })).rejects.toMatchObject({ code: 'INVALID_CURRENT_PASSWORD' });

    const pwResult = await changeStaffPassword({
      staffUserId: staffId,
      currentPassword: initialPassword,
      newPassword: 'NewStaffPass2!',
      currentSessionId: currentSid,
    });
    expect(pwResult).toEqual({ changed: true });

    // Other session must be revoked, while current session stays active.
    const remainingSessions = await pool.query<{ sid: string }>(
      `SELECT sid FROM public.express_sessions WHERE sess::jsonb ->> 'userId' = $1`,
      [created.id],
    );
    expect(remainingSessions.rows.map((r) => r.sid)).toEqual([currentSid]);

    // CLI reset-password revokes all sessions and updates Argon2 hash.
    const cliReset = await resetStaffPasswordViaCli({
      identifier: uniqueEmail,
      newPassword: 'CliResetPass3!',
    });
    expect(cliReset?.revokedSessions).toBe(1);

    const [userRow] = await db
      .select({ passwordHash: users.passwordHash })
      .from(users)
      .where(inArray(users.id, [staffId]));
    expect(await verifyPassword(userRow!.passwordHash!, 'CliResetPass3!')).toBe(true);
    expect(await verifyPassword(userRow!.passwordHash!, initialPassword)).toBe(false);

    // CLI deactivate & reactivate.
    const deactivated = await setStaffAccountStatusViaCli({ identifier: created.user_name, status: 'inactive' });
    expect(deactivated?.status).toBe('inactive');

    const reactivated = await setStaffAccountStatusViaCli({ identifier: created.id, status: 'active' });
    expect(reactivated?.status).toBe('active');
  });

  it('enforces users_role_check at database level to reject legacy super_admin role', async () => {
    await expect(
      db.insert(users).values({
        userName: `legacy_sa_check_${Date.now()}`,
        email: `legacy.sa.${Date.now()}@example.com`,
        role: 'super_admin',
        status: 'active',
      }),
    ).rejects.toThrow();
  });
});
