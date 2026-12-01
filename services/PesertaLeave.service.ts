import crypto from 'node:crypto';
import { and, eq, gte, inArray, isNull, lte, sql } from 'drizzle-orm';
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
import { jakartaToday } from './accountCredentials.js';
import { hashPassword, verifyPassword } from './password.js';
import { normalizeIndonesianMobilePhone } from './phone.js';

export type ParticipantLeaveType = 'Izin' | 'Sakit';

export async function createParticipantLeaveRequest(input: {
  participantUserId: number;
  type: ParticipantLeaveType;
  startDate: string;
  endDate: string;
  reason: string;
}) {
  const trimmedReason = input.reason.trim();
  if (input.endDate < input.startDate) {
    throw Object.assign(new Error('INVALID_LEAVE_DATE_RANGE'), {
      code: 'INVALID_LEAVE_DATE_RANGE',
      message: 'Tanggal selesai izin tidak boleh lebih awal dari tanggal mulai.',
    });
  }

  return db.transaction(async (tx) => {
    const activeRows = await tx
      .select({
        mulaiPrakerin: peserta.mulaiPrakerin,
        selesaiPrakerin: peserta.selesaiPrakerin,
      })
      .from(peserta)
      .innerJoin(users, eq(users.id, peserta.userId))
      .innerJoin(placements, eq(placements.participantUserId, peserta.userId))
      .where(and(
        eq(peserta.userId, input.participantUserId),
        eq(users.role, 'peserta'),
        eq(users.status, 'active'),
        isNull(users.deletedAt),
        isNull(peserta.deletedAt),
        isNull(placements.deletedAt),
        eq(placements.status, 'Aktif'),
      ))
      .limit(1);

    const active = activeRows[0];
    if (!active) {
      throw Object.assign(new Error('PARTICIPANT_NOT_ACTIVE'), {
        code: 'PARTICIPANT_NOT_ACTIVE',
        message: 'Akun atau penempatan peserta tidak aktif.',
      });
    }

    if (input.startDate < active.mulaiPrakerin || input.endDate > active.selesaiPrakerin) {
      throw Object.assign(new Error('LEAVE_OUTSIDE_PLACEMENT_PERIOD'), {
        code: 'LEAVE_OUTSIDE_PLACEMENT_PERIOD',
        message: `Tanggal pengajuan harus berada dalam periode penempatan (${active.mulaiPrakerin} s/d ${active.selesaiPrakerin}).`,
      });
    }

    const overlapping = await tx
      .select({ id: absenceRequests.id })
      .from(absenceRequests)
      .where(and(
        eq(absenceRequests.participantUserId, input.participantUserId),
        inArray(absenceRequests.status, ['pending', 'approved']),
        lte(absenceRequests.startDate, input.endDate),
        gte(absenceRequests.endDate, input.startDate),
      ))
      .limit(1);

    if (overlapping[0]) {
      throw Object.assign(new Error('OVERLAPPING_LEAVE_REQUEST'), {
        code: 'OVERLAPPING_LEAVE_REQUEST',
        message: 'Sudah terdapat pengajuan izin aktif atau menunggu pada rentang tanggal tersebut.',
      });
    }

    const existingPresentSessions = await tx
      .select({ id: workSessions.id })
      .from(workSessions)
      .innerJoin(attendanceRecords, eq(attendanceRecords.workSessionId, workSessions.id))
      .where(and(
        eq(workSessions.participantUserId, input.participantUserId),
        gte(workSessions.workDate, input.startDate),
        lte(workSessions.workDate, input.endDate),
        inArray(attendanceRecords.status, ['in_progress', 'completed']),
      ))
      .limit(1);

    if (existingPresentSessions[0]) {
      throw Object.assign(new Error('ATTENDANCE_CONFLICT'), {
        code: 'ATTENDANCE_CONFLICT',
        message: 'Tidak dapat mengajukan izin pada tanggal yang sudah memiliki presensi masuk.',
      });
    }

    const inserted = await tx
      .insert(absenceRequests)
      .values({
        requestedBy: input.participantUserId,
        participantUserId: input.participantUserId,
        startDate: input.startDate,
        endDate: input.endDate,
        type: input.type,
        reason: trimmedReason,
        status: 'pending',
        version: 1,
      })
      .returning({
        id: absenceRequests.id,
        type: absenceRequests.type,
        start_date: absenceRequests.startDate,
        end_date: absenceRequests.endDate,
        reason: absenceRequests.reason,
        status: absenceRequests.status,
        version: absenceRequests.version,
        created_at: absenceRequests.createdAt,
      });

    const created = inserted[0];
    if (!created) throw new Error('LEAVE_CREATE_FAILED');

    await tx.insert(auditEvents).values({
      actorUserId: input.participantUserId,
      authorityScope: 'peserta',
      action: 'participant_leave_requested',
      entityType: 'absense_request',
      entityId: String(created.id),
      requestId: crypto.randomUUID(),
      safeChanges: {
        type: input.type,
        startDate: input.startDate,
        endDate: input.endDate,
        status: 'pending',
      },
    });

    return {
      ...created,
      id: String(created.id),
    };
  });
}

export async function cancelParticipantLeaveRequest(input: {
  participantUserId: number;
  leaveId: number;
}) {
  return db.transaction(async (tx) => {
    const rows = await tx
      .select({
        id: absenceRequests.id,
        status: absenceRequests.status,
        version: absenceRequests.version,
      })
      .from(absenceRequests)
      .where(and(
        eq(absenceRequests.id, input.leaveId),
        eq(absenceRequests.participantUserId, input.participantUserId),
      ))
      .limit(1);

    const existing = rows[0];
    if (!existing) return null;

    if (existing.status !== 'pending') {
      throw Object.assign(new Error('LEAVE_NOT_CANCELLABLE'), {
        code: 'LEAVE_NOT_CANCELLABLE',
        message: 'Hanya pengajuan dengan status Menunggu yang dapat dibatalkan.',
      });
    }

    const updated = await tx
      .update(absenceRequests)
      .set({
        status: 'cancelled',
        version: existing.version + 1,
        updatedAt: sql`CURRENT_TIMESTAMP(6)`,
      })
      .where(and(eq(absenceRequests.id, existing.id), eq(absenceRequests.version, existing.version)))
      .returning({ id: absenceRequests.id, status: absenceRequests.status, version: absenceRequests.version });

    if (!updated[0]) {
      throw Object.assign(new Error('LEAVE_VERSION_CONFLICT'), {
        code: 'LEAVE_VERSION_CONFLICT',
        message: 'Pengajuan izin baru saja berubah. Muat ulang halaman.',
      });
    }

    await tx.insert(auditEvents).values({
      actorUserId: input.participantUserId,
      authorityScope: 'peserta',
      action: 'participant_leave_cancelled',
      entityType: 'absense_request',
      entityId: String(existing.id),
      requestId: crypto.randomUUID(),
      safeChanges: { previousStatus: existing.status, nextStatus: 'cancelled' },
    });

    return { id: String(updated[0].id), status: updated[0].status };
  });
}

export async function updateParticipantPhone(input: {
  participantUserId: number;
  phone: string;
}) {
  const normalizedPhone = normalizeIndonesianMobilePhone(input.phone);
  if (!normalizedPhone) {
    throw Object.assign(new Error('INVALID_PHONE'), {
      code: 'INVALID_PHONE',
      message: 'Nomor telepon harus berupa nomor seluler Indonesia yang valid (contoh: 08123456789).',
    });
  }

  return db.transaction(async (tx) => {
    const participantRows = await tx
      .select({ id: peserta.id })
      .from(peserta)
      .innerJoin(users, eq(users.id, peserta.userId))
      .where(and(
        eq(peserta.userId, input.participantUserId),
        eq(users.role, 'peserta'),
        isNull(users.deletedAt),
        isNull(peserta.deletedAt),
      ))
      .limit(1);

    if (!participantRows[0]) return null;

    await tx
      .update(peserta)
      .set({ noTelp: normalizedPhone, updatedAt: sql`CURRENT_TIMESTAMP(6)` })
      .where(eq(peserta.userId, input.participantUserId));

    await tx
      .update(users)
      .set({ noTelp: normalizedPhone, updatedAt: sql`CURRENT_TIMESTAMP(6)` })
      .where(eq(users.id, input.participantUserId));

    await tx.insert(auditEvents).values({
      actorUserId: input.participantUserId,
      authorityScope: 'peserta',
      action: 'participant_phone_updated',
      entityType: 'peserta',
      entityId: String(input.participantUserId),
      requestId: crypto.randomUUID(),
      safeChanges: { updatedOn: jakartaToday() },
    });

    return { no_telp: normalizedPhone };
  });
}

export async function changeParticipantPassword(input: {
  participantUserId: number;
  currentPassword: string;
  newPassword: string;
}) {
  const userRows = await db
    .select({
      id: users.id,
      passwordHash: users.passwordHash,
      status: users.status,
    })
    .from(users)
    .where(and(
      eq(users.id, input.participantUserId),
      eq(users.role, 'peserta'),
      isNull(users.deletedAt),
    ))
    .limit(1);

  const user = userRows[0];
  if (!user || user.status !== 'active') return null;

  const isCurrentValid = user.passwordHash ? await verifyPassword(user.passwordHash, input.currentPassword) : false;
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
  await db
    .update(users)
    .set({ passwordHash: nextHash, updatedAt: sql`CURRENT_TIMESTAMP(6)` })
    .where(eq(users.id, user.id));

  await db.insert(auditEvents).values({
    actorUserId: input.participantUserId,
    authorityScope: 'peserta',
    action: 'participant_password_changed',
    entityType: 'user',
    entityId: String(user.id),
    requestId: crypto.randomUUID(),
    safeChanges: { updatedOn: jakartaToday() },
  });

  return { changed: true };
}
