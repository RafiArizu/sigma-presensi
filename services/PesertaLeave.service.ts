import { and, eq, gte, inArray, isNull, lte, ne, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import {
  absenseRequestInSigmaPresensi as absenceRequests,
  attendanceDocumentInSigmaPresensi as attendanceDocuments,
  attendanceRecordsInSigmaPresensi as attendanceRecords,
  pesertaInSigmaPresensi as peserta,
  placementsInSigmaPresensi as placements,
  usersInSigmaPresensi as users,
  workSessionsInSigmaPresensi as workSessions,
} from '../db/schema/schema.js';
import { logActivity, type ActivityLogInput } from '../adapters/activityLogger.js';
import { deletePrivateDocument, parseValidatedDocumentDataUrl, savePrivateDocument } from '../adapters/privateDocumentStorage.js';
import {
  DEFAULT_ACCOUNT_PASSWORD,
  jakartaToday,
  validateAccountName,
} from './accountCredentials.js';
import { hashPassword, verifyPassword } from './password.js';
import { normalizeIndonesianMobilePhone } from './phone.js';
import { revokeUserExpressSessions } from './StaffAccountAdmin.service.js';

export type ParticipantLeaveType = 'Izin' | 'Sakit';

const DOCUMENT_RETENTION_DAYS = 30;

export async function createParticipantLeaveRequest(input: {
  participantUserId: number;
  type: ParticipantLeaveType;
  startDate?: string;
  endDate?: string;
  reason: string;
  attachmentDataUrl?: string;
}) {
  const today = jakartaToday();
  const startDate = input.startDate ?? today;
  const endDate = input.endDate ?? startDate;
  const trimmedReason = input.reason.trim();
  if (endDate < startDate) {
    throw Object.assign(new Error('INVALID_LEAVE_DATE_RANGE'), {
      code: 'INVALID_LEAVE_DATE_RANGE',
      message: 'Tanggal selesai izin tidak boleh lebih awal dari tanggal mulai.',
    });
  }

  if (input.attachmentDataUrl) {
    parseValidatedDocumentDataUrl(input.attachmentDataUrl);
  }

  const storedDocument = input.attachmentDataUrl
    ? await savePrivateDocument({
        ownerUserId: input.participantUserId,
        dataUrl: input.attachmentDataUrl,
        monthPartition: startDate.slice(0, 7),
      })
    : null;

  try {
    let pendingAudit: ActivityLogInput | null = null;
    const createdLeave = await db.transaction(async (tx) => {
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

      if (startDate < active.mulaiPrakerin || endDate > active.selesaiPrakerin) {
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
          lte(absenceRequests.startDate, endDate),
          gte(absenceRequests.endDate, startDate),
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
          gte(workSessions.workDate, startDate),
          lte(workSessions.workDate, endDate),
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
          startDate,
          endDate,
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

      let documentId: string | null = null;
      if (storedDocument) {
        const retentionUntil = new Date(Date.now() + DOCUMENT_RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();
        const insertedDoc = await tx
          .insert(attendanceDocuments)
          .values({
            ownerUserId: input.participantUserId,
            absenseRequestId: created.id,
            mimeType: storedDocument.mimeType,
            sizeBytes: storedDocument.sizeBytes,
            privateStorageKey: storedDocument.storageKey,
            retentionUntil,
          })
          .returning({ id: attendanceDocuments.id });
        documentId = insertedDoc[0] ? String(insertedDoc[0].id) : null;
      }

      pendingAudit = {
        actorUserId: input.participantUserId,
        authorityScope: 'peserta',
        action: 'participant_leave_requested',
        entityType: 'absense_request',
        entityId: String(created.id),
        safeChanges: {
          type: input.type,
          startDate,
          endDate,
          status: 'pending',
          hasDocument: Boolean(documentId),
        },
      };

      return {
        ...created,
        id: String(created.id),
        document_id: documentId,
      };
    });

    if (pendingAudit) {
      logActivity(pendingAudit);
    }

    return createdLeave;
  } catch (error) {
    if (storedDocument) {
      await deletePrivateDocument(storedDocument.storageKey);
    }
    throw error;
  }
}

export async function cancelParticipantLeaveRequest(input: {
  participantUserId: number;
  leaveId: number;
}) {
  let pendingAudit: ActivityLogInput | null = null;
  const cancelled = await db.transaction(async (tx) => {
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

    pendingAudit = {
      actorUserId: input.participantUserId,
      authorityScope: 'peserta',
      action: 'participant_leave_cancelled',
      entityType: 'absense_request',
      entityId: String(existing.id),
      safeChanges: { previousStatus: existing.status, nextStatus: 'cancelled' },
    };

    return { id: String(updated[0].id), status: updated[0].status };
  });

  if (pendingAudit) {
    logActivity(pendingAudit);
  }

  return cancelled;
}

export async function updateParticipantLeaveRequest(input: {
  participantUserId: number;
  leaveId: number;
  type: ParticipantLeaveType;
  reason: string;
  attachmentDataUrl?: string;
  removeAttachment?: boolean;
}) {
  const trimmedReason = input.reason.trim();
  if (input.attachmentDataUrl) {
    parseValidatedDocumentDataUrl(input.attachmentDataUrl);
  }

  const storedDocument = input.attachmentDataUrl
    ? await savePrivateDocument({
        ownerUserId: input.participantUserId,
        dataUrl: input.attachmentDataUrl,
        monthPartition: jakartaToday().slice(0, 7),
      })
    : null;

  const keysToDeleteAfterCommit: string[] = [];

  try {
    let pendingAudit: ActivityLogInput | null = null;
    const result = await db.transaction(async (tx) => {
      const activeRows = await tx
        .select({ userId: peserta.userId })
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

      if (!activeRows[0]) {
        throw Object.assign(new Error('PARTICIPANT_NOT_ACTIVE'), {
          code: 'PARTICIPANT_NOT_ACTIVE',
          message: 'Akun atau penempatan peserta tidak aktif.',
        });
      }

      const existingRows = await tx
        .select({
          id: absenceRequests.id,
          type: absenceRequests.type,
          status: absenceRequests.status,
          version: absenceRequests.version,
        })
        .from(absenceRequests)
        .where(and(
          eq(absenceRequests.id, input.leaveId),
          eq(absenceRequests.participantUserId, input.participantUserId),
        ))
        .limit(1);

      const existing = existingRows[0];
      if (!existing) return null;

      if (existing.status !== 'pending') {
        throw Object.assign(new Error('LEAVE_NOT_EDITABLE'), {
          code: 'LEAVE_NOT_EDITABLE',
          message: 'Hanya pengajuan dengan status Menunggu yang dapat diubah.',
        });
      }

      const updated = await tx
        .update(absenceRequests)
        .set({
          type: input.type,
          reason: trimmedReason,
          version: existing.version + 1,
          updatedAt: sql`CURRENT_TIMESTAMP(6)`,
        })
        .where(and(eq(absenceRequests.id, existing.id), eq(absenceRequests.version, existing.version)))
        .returning({
          id: absenceRequests.id,
          type: absenceRequests.type,
          start_date: absenceRequests.startDate,
          end_date: absenceRequests.endDate,
          reason: absenceRequests.reason,
          status: absenceRequests.status,
          version: absenceRequests.version,
        });

      const updatedRow = updated[0];
      if (!updatedRow) {
        throw Object.assign(new Error('LEAVE_VERSION_CONFLICT'), {
          code: 'LEAVE_VERSION_CONFLICT',
          message: 'Pengajuan izin baru saja berubah. Muat ulang halaman.',
        });
      }

      const existingDocs = await tx
        .select({
          id: attendanceDocuments.id,
          privateStorageKey: attendanceDocuments.privateStorageKey,
        })
        .from(attendanceDocuments)
        .where(and(
          eq(attendanceDocuments.absenseRequestId, existing.id),
          eq(attendanceDocuments.ownerUserId, input.participantUserId),
        ));

      let documentId: string | null = existingDocs[0] ? String(existingDocs[0].id) : null;

      if (storedDocument || input.removeAttachment) {
        if (existingDocs.length > 0) {
          for (const doc of existingDocs) {
            keysToDeleteAfterCommit.push(doc.privateStorageKey);
          }
          await tx
            .delete(attendanceDocuments)
            .where(and(
              eq(attendanceDocuments.absenseRequestId, existing.id),
              eq(attendanceDocuments.ownerUserId, input.participantUserId),
            ));
        }

        if (storedDocument) {
          const retentionUntil = new Date(Date.now() + DOCUMENT_RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();
          const insertedDoc = await tx
            .insert(attendanceDocuments)
            .values({
              ownerUserId: input.participantUserId,
              absenseRequestId: existing.id,
              mimeType: storedDocument.mimeType,
              sizeBytes: storedDocument.sizeBytes,
              privateStorageKey: storedDocument.storageKey,
              retentionUntil,
            })
            .returning({ id: attendanceDocuments.id });
          documentId = insertedDoc[0] ? String(insertedDoc[0].id) : null;
        } else {
          documentId = null;
        }
      }

      pendingAudit = {
        actorUserId: input.participantUserId,
        authorityScope: 'peserta',
        action: 'participant_leave_updated',
        entityType: 'absense_request',
        entityId: String(existing.id),
        safeChanges: {
          previousType: existing.type,
          nextType: input.type,
          replacedDocument: Boolean(storedDocument),
          removedDocument: Boolean(input.removeAttachment && !storedDocument),
        },
      };

      return {
        ...updatedRow,
        id: String(updatedRow.id),
        document_id: documentId,
      };
    });

    if (pendingAudit) {
      logActivity(pendingAudit);
    }

    if (result && keysToDeleteAfterCommit.length > 0) {
      await Promise.all(keysToDeleteAfterCommit.map((key) => deletePrivateDocument(key)));
    } else if (!result && storedDocument) {
      await deletePrivateDocument(storedDocument.storageKey);
    }

    return result;
  } catch (error) {
    if (storedDocument) {
      await deletePrivateDocument(storedDocument.storageKey);
    }
    throw error;
  }
}

export async function updateParticipantProfile(input: {
  participantUserId: number;
  accountName?: string;
  phone: string;
  email?: string;
}) {
  const normalizedPhone = normalizeIndonesianMobilePhone(input.phone);
  if (!normalizedPhone) {
    throw Object.assign(new Error('INVALID_PHONE'), {
      code: 'INVALID_PHONE',
      message: 'Nomor telepon harus berupa nomor seluler Indonesia yang valid (contoh: 08123456789).',
    });
  }

  const normalizedAccountName = input.accountName !== undefined
    ? validateAccountName(input.accountName)
    : undefined;

  let normalizedEmail: string | undefined;
  if (input.email !== undefined) {
    const trimmedEmail = input.email.trim();
    if (!trimmedEmail || trimmedEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      throw Object.assign(new Error('INVALID_EMAIL'), {
        code: 'INVALID_EMAIL',
        message: 'Format email tidak valid.',
      });
    }
    normalizedEmail = trimmedEmail;
  }

  let pendingAudit: ActivityLogInput | null = null;
  const updatedProfile = await db.transaction(async (tx) => {
    const participantRows = await tx
      .select({ id: peserta.id, currentEmail: users.email, currentName: peserta.namaLengkap })
      .from(peserta)
      .innerJoin(users, eq(users.id, peserta.userId))
      .where(and(
        eq(peserta.userId, input.participantUserId),
        eq(users.role, 'peserta'),
        isNull(users.deletedAt),
        isNull(peserta.deletedAt),
      ))
      .limit(1);

    const participantRow = participantRows[0];
    if (!participantRow) return null;

    if (normalizedEmail !== undefined) {
      const duplicateRows = await tx
        .select({ id: users.id })
        .from(users)
        .where(and(
          sql`lower(${users.email}) = lower(${normalizedEmail})`,
          ne(users.id, input.participantUserId),
        ))
        .limit(1);

      if (duplicateRows[0]) {
        throw Object.assign(new Error('EMAIL_ALREADY_USED'), {
          code: 'EMAIL_ALREADY_USED',
          message: 'Email sudah digunakan oleh akun lain.',
        });
      }
    }

    await tx
      .update(peserta)
      .set({
        ...(normalizedAccountName !== undefined ? { namaLengkap: normalizedAccountName } : {}),
        noTelp: normalizedPhone,
        updatedAt: sql`CURRENT_TIMESTAMP(6)`,
      })
      .where(eq(peserta.userId, input.participantUserId));

    await tx
      .update(users)
      .set({
        noTelp: normalizedPhone,
        ...(normalizedAccountName !== undefined ? { namaAkun: normalizedAccountName } : {}),
        ...(normalizedEmail !== undefined ? { email: normalizedEmail } : {}),
        updatedAt: sql`CURRENT_TIMESTAMP(6)`,
      })
      .where(eq(users.id, input.participantUserId));

    pendingAudit = {
      actorUserId: input.participantUserId,
      authorityScope: 'peserta',
      action: normalizedEmail !== undefined || normalizedAccountName !== undefined
        ? 'participant_profile_updated'
        : 'participant_phone_updated',
      entityType: 'peserta',
      entityId: String(input.participantUserId),
      safeChanges: {
        updatedOn: jakartaToday(),
        ...(normalizedEmail !== undefined && normalizedEmail !== participantRow.currentEmail ? { emailChanged: true } : {}),
        ...(normalizedAccountName !== undefined && normalizedAccountName !== participantRow.currentName ? { accountNameChanged: true } : {}),
      },
    };

    return {
      nama_lengkap: normalizedAccountName ?? participantRow.currentName,
      no_telp: normalizedPhone,
      email: normalizedEmail ?? participantRow.currentEmail,
    };
  });

  if (pendingAudit) {
    logActivity(pendingAudit);
  }

  return updatedProfile;
}

export async function updateParticipantPhone(input: {
  participantUserId: number;
  phone: string;
}) {
  return updateParticipantProfile(input);
}

export async function changeParticipantPassword(input: {
  participantUserId: number;
  currentPassword?: string;
  newPassword: string;
  currentSessionId?: string;
}) {
  if (input.newPassword.length < 8 || !/\d/.test(input.newPassword) || !/[^A-Za-z0-9\s]/.test(input.newPassword)) {
    throw Object.assign(new Error('WEAK_PASSWORD'), {
      code: 'WEAK_PASSWORD',
      message: 'Password baru wajib minimal 8 karakter dengan kombinasi angka dan karakter unik (seperti *, #, !, @).',
    });
  }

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

  const usingDefaultPassword = user.passwordHash
    ? await verifyPassword(user.passwordHash, DEFAULT_ACCOUNT_PASSWORD)
    : false;
  const providedCurrent = input.currentPassword && input.currentPassword.length > 0
    ? input.currentPassword
    : undefined;

  if (usingDefaultPassword && !providedCurrent) {
    if (input.newPassword === DEFAULT_ACCOUNT_PASSWORD) {
      throw Object.assign(new Error('SAME_PASSWORD'), {
        code: 'SAME_PASSWORD',
        message: 'Password baru tidak boleh sama dengan password default.',
      });
    }
  } else {
    if (!providedCurrent) {
      throw Object.assign(new Error('INVALID_CURRENT_PASSWORD'), {
        code: 'INVALID_CURRENT_PASSWORD',
        message: 'Password saat ini wajib diisi.',
      });
    }

    const isCurrentValid = user.passwordHash ? await verifyPassword(user.passwordHash, providedCurrent) : false;
    if (!isCurrentValid) {
      throw Object.assign(new Error('INVALID_CURRENT_PASSWORD'), {
        code: 'INVALID_CURRENT_PASSWORD',
        message: 'Password saat ini tidak sesuai.',
      });
    }

    if (providedCurrent === input.newPassword) {
      throw Object.assign(new Error('SAME_PASSWORD'), {
        code: 'SAME_PASSWORD',
        message: 'Password baru tidak boleh sama dengan password saat ini.',
      });
    }
  }

  const nextHash = await hashPassword(input.newPassword);
  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({ passwordHash: nextHash, updatedAt: sql`CURRENT_TIMESTAMP(6)` })
      .where(eq(users.id, user.id));
  });

  logActivity({
    actorUserId: input.participantUserId,
    authorityScope: 'peserta',
    action: 'participant_password_changed',
    entityType: 'user',
    entityId: String(user.id),
    safeChanges: {
      updatedOn: jakartaToday(),
      firstTimeChange: usingDefaultPassword,
    },
  });

  await revokeUserExpressSessions(user.id, input.currentSessionId);

  return { changed: true };
}
