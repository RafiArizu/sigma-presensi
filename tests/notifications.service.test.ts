import { afterAll, describe, expect, it } from 'vitest';
import { eq, inArray } from 'drizzle-orm';
import { pool } from '../config/database.js';
import { db } from '../db/client.js';
import {
  absenseRequestInSigmaPresensi as absenceRequests,
  attendanceRecordsInSigmaPresensi as attendanceRecords,
  auditEventsInSigmaPresensi as auditEvents,
  pesertaInSigmaPresensi as peserta,
  placementsInSigmaPresensi as placements,
  usersInSigmaPresensi as users,
  workSessionsInSigmaPresensi as workSessions,
} from '../db/schema/schema.js';
import { pesertaNotificationsController } from '../controllers/peserta/PesertaPortal.controller.js';
import { staffNotificationsController } from '../controllers/staff/StaffNotifications.controller.js';
import { healthRouter } from '../routes/health.routes.js';
import { DEFAULT_ACCOUNT_PASSWORD, jakartaToday } from '../services/accountCredentials.js';
import { changeParticipantPassword, createParticipantLeaveRequest } from '../services/PesertaLeave.service.js';
import { createStaffParticipant } from '../services/StaffParticipant.service.js';

function runController(handler: typeof staffNotificationsController | typeof pesertaNotificationsController, userId: string) {
  return new Promise<{ statusCode: number; payload: unknown }>((resolve, reject) => {
    let statusCode = 200;
    const res = {
      status(code: number) {
        statusCode = code;
        return this;
      },
      json(data: unknown) {
        resolve({ statusCode, payload: data });
        return this;
      },
    };
    Promise.resolve(handler({ session: { userId } } as never, res as never, (err?: unknown) => {
      if (err) reject(err);
    })).catch(reject);
  });
}

describe('Notifications service, controllers, and routes (peserta & staff_presensi)', () => {
  const createdUserIds: number[] = [];
  const createdPlacementIds: string[] = [];

  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await db.delete(absenceRequests).where(inArray(absenceRequests.participantUserId, createdUserIds));
      const sessionRows = await db
        .select({ id: workSessions.id })
        .from(workSessions)
        .where(inArray(workSessions.participantUserId, createdUserIds));
      const sessionIds = sessionRows.map((row) => row.id);
      if (sessionIds.length > 0) {
        await db.delete(attendanceRecords).where(inArray(attendanceRecords.workSessionId, sessionIds));
        await db.delete(workSessions).where(inArray(workSessions.id, sessionIds));
      }
      await db.delete(auditEvents).where(inArray(auditEvents.actorUserId, createdUserIds));
    }
    if (createdPlacementIds.length > 0) {
      await db.delete(placements).where(inArray(placements.id, createdPlacementIds.map((id) => BigInt(id))));
    }
    if (createdUserIds.length > 0) {
      await db.delete(peserta).where(inArray(peserta.userId, createdUserIds));
      await db.delete(users).where(inArray(users.id, createdUserIds));
    }
    await pool.end();
  });

  it('registers role-scoped notification endpoints on healthRouter', () => {
    const layers = (healthRouter as unknown as {
      stack: Array<{ route?: { path: string; methods: Record<string, boolean> } }>;
    }).stack;

    const paths = layers
      .filter((layer) => layer.route)
      .map((layer) => ({
        path: layer.route!.path,
        methods: Object.keys(layer.route!.methods),
      }));

    expect(paths).toContainEqual({ path: '/staff/notifications', methods: ['get'] });
    expect(paths).toContainEqual({ path: '/peserta/notifications', methods: ['get'] });
  });

  it('returns live operational and participant notifications for staff_presensi and peserta', async () => {
    const [staffRow] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.role, 'staff_presensi'))
      .limit(1);
    if (!staffRow) return;

    const today = jakartaToday();
    const created = await createStaffParticipant(String(staffRow.id), {
      name: 'Notifikasi Uji Peserta',
      email: `notif.uji.${Date.now()}@example.com`,
      phone: '+6281234567801',
      institutionType: 'Sekolah',
      institutionName: 'SMK Notifikasi',
      programType: 'PKL',
      startDate: today,
      endDate: today,
    });
    const participantUserId = Number(created!.participant_user_id);
    createdUserIds.push(participantUserId);
    createdPlacementIds.push(created!.placement_id);

    await createParticipantLeaveRequest({
      participantUserId,
      type: 'Izin',
      startDate: today,
      endDate: today,
      reason: 'Mengurus surat keterangan magang dari sekolah.',
    });

    const staffRes = await runController(staffNotificationsController, String(staffRow.id));
    expect(staffRes.statusCode).toBe(200);
    const staffPayload = staffRes.payload as { owner_id: string; items: Array<{ id: string; category: string; title: string }> };
    expect(staffPayload.owner_id).toBe(String(staffRow.id));
    expect(staffPayload.items.some((item) => item.category === 'izin' && item.title.includes('Notifikasi Uji Peserta'))).toBe(true);

    const pesertaRes = await runController(pesertaNotificationsController, String(participantUserId));
    expect(pesertaRes.statusCode).toBe(200);
    const pesertaPayload = pesertaRes.payload as { owner_id: string; items: Array<{ id: string; category: string; title: string; message: string }> };
    expect(pesertaPayload.owner_id).toBe(String(participantUserId));
    expect(pesertaPayload.items.some((item) => item.category === 'izin' && item.title.includes('menunggu keputusan'))).toBe(true);
    expect(pesertaPayload.items.some((item) => item.id === 'peserta:default-password-reminder' && item.message === 'Anda belum mengganti password! silahkan ganti password untuk keamanan akun anda.')).toBe(true);

    await changeParticipantPassword({
      participantUserId,
      currentPassword: DEFAULT_ACCOUNT_PASSWORD,
      newPassword: 'PasswordBaru123!',
    });

    const pesertaResAfter = await runController(pesertaNotificationsController, String(participantUserId));
    expect(pesertaResAfter.statusCode).toBe(200);
    const pesertaPayloadAfter = pesertaResAfter.payload as { items: Array<{ id: string }> };
    expect(pesertaPayloadAfter.items.some((item) => item.id === 'peserta:default-password-reminder')).toBe(false);
  });
});
