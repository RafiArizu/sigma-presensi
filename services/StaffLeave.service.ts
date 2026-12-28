import { and, eq, gte, inArray, isNull, lte, sql } from 'drizzle-orm';
import { logActivity, type ActivityLogInput } from '../adapters/activityLogger.js';
import { db } from '../db/client.js';
import {
  absenseDecisionsInSigmaPresensi as absenceDecisions,
  absenseRequestInSigmaPresensi as absenceRequests,
  attendanceDocumentInSigmaPresensi as attendanceDocuments,
  attendanceRecordsInSigmaPresensi as attendanceRecords,
  pesertaInSigmaPresensi as peserta,
  placementsInSigmaPresensi as placements,
  usersInSigmaPresensi as users,
  workSessionsInSigmaPresensi as workSessions,
} from '../db/schema/schema.js';
import {
  StaffLeaveModel,
  toDbLeaveStatus,
  toStaffLeaveRequestItem,
  type StaffLeaveRequestItem,
  type StaffLeaveStatus,
} from '../models/StaffLeaveModel.js';
import { jakartaToday } from './accountCredentials.js';
import { runDailyAttendanceCycle } from './DailyWorkSession.service.js';

export async function listStaffLeaveRequests(): Promise<StaffLeaveRequestItem[]> {
  return StaffLeaveModel.listAll();
}

export async function updateStaffLeaveRequest(input: {
  staffUserId: number;
  leaveId: number;
  status: StaffLeaveStatus;
  rejectionReason?: string;
}): Promise<StaffLeaveRequestItem | null> {
  const trimmedRejectionReason = input.rejectionReason?.trim() ?? '';
  const nextDbStatus = toDbLeaveStatus(input.status);
  const today = jakartaToday();

  if (nextDbStatus === 'rejected' && trimmedRejectionReason.length === 0) {
    throw Object.assign(new Error('REJECTION_REASON_REQUIRED'), {
      code: 'REJECTION_REASON_REQUIRED',
      message: 'Alasan penolakan wajib diisi saat menolak pengajuan izin.',
    });
  }

  let pendingAudit: ActivityLogInput | null = null;
  const updatedItem = await db.transaction(async (tx) => {
    const scopedParticipantIds = tx
      .select({ userId: placements.participantUserId })
      .from(placements)
      .where(isNull(placements.deletedAt));

    const existingRows = await tx
      .select({
        id: absenceRequests.id,
        participantUserId: absenceRequests.participantUserId,
        participantName: peserta.namaLengkap,
        fallbackName: users.namaAkun,
        fallbackUserName: users.userName,
        type: absenceRequests.type,
        startDate: absenceRequests.startDate,
        endDate: absenceRequests.endDate,
        reason: absenceRequests.reason,
        status: absenceRequests.status,
        version: absenceRequests.version,
      })
      .from(absenceRequests)
      .innerJoin(peserta, eq(peserta.userId, absenceRequests.participantUserId))
      .innerJoin(users, eq(users.id, absenceRequests.participantUserId))
      .where(and(
        eq(absenceRequests.id, input.leaveId),
        inArray(absenceRequests.status, ['pending', 'approved', 'rejected']),
        isNull(peserta.deletedAt),
        isNull(users.deletedAt),
        eq(users.role, 'peserta'),
        inArray(absenceRequests.participantUserId, scopedParticipantIds),
      ))
      .limit(1);

    const existing = existingRows[0];
    if (!existing) return null;

    const nextVersion = existing.version + 1;
    const updatedRows = await tx
      .update(absenceRequests)
      .set({
        status: nextDbStatus,
        version: nextVersion,
        updatedAt: sql`CURRENT_TIMESTAMP(6)`,
      })
      .where(and(
        eq(absenceRequests.id, existing.id),
        eq(absenceRequests.version, existing.version),
      ))
      .returning({
        id: absenceRequests.id,
        status: absenceRequests.status,
      });

    const updated = updatedRows[0];
    if (!updated) {
      throw Object.assign(new Error('LEAVE_VERSION_CONFLICT'), {
        code: 'LEAVE_VERSION_CONFLICT',
        message: 'Pengajuan izin baru saja berubah. Muat ulang halaman.',
      });
    }

    const decisionReason = nextDbStatus === 'rejected'
      ? trimmedRejectionReason
      : nextDbStatus === 'approved'
        ? 'Disetujui oleh Staff Presensi'
        : null;

    if (nextDbStatus === 'approved' || nextDbStatus === 'rejected') {
      await tx.insert(absenceDecisions).values({
        absenseRequestId: existing.id,
        decidedBy: input.staffUserId,
        requestVersion: nextVersion,
        decision: nextDbStatus,
        reason: decisionReason!,
      });
    }

    if (nextDbStatus === 'approved') {
      const candidateSessions = await tx
        .select({
          sessionId: workSessions.id,
          recordId: attendanceRecords.id,
          recordStatus: attendanceRecords.status,
          effectiveCheckInAt: attendanceRecords.effectiveCheckInAt,
        })
        .from(workSessions)
        .leftJoin(attendanceRecords, eq(attendanceRecords.workSessionId, workSessions.id))
        .where(and(
          eq(workSessions.participantUserId, existing.participantUserId),
          gte(workSessions.workDate, existing.startDate),
          lte(workSessions.workDate, existing.endDate),
          eq(workSessions.status, 'planned'),
        ));

      const sessionIdsToCancel: number[] = [];
      const recordIdsToReset: number[] = [];
      for (const session of candidateSessions) {
        if (session.effectiveCheckInAt) continue;
        if (session.recordStatus === 'in_progress' || session.recordStatus === 'completed') continue;
        sessionIdsToCancel.push(session.sessionId);
        if (session.recordId && session.recordStatus !== 'not_started') {
          recordIdsToReset.push(session.recordId);
        }
      }

      if (sessionIdsToCancel.length > 0) {
        await tx
          .update(workSessions)
          .set({ status: 'cancelled', updatedAt: sql`CURRENT_TIMESTAMP(6)` })
          .where(inArray(workSessions.id, sessionIdsToCancel));
      }
      if (recordIdsToReset.length > 0) {
        await tx
          .update(attendanceRecords)
          .set({
            status: 'not_started',
            version: sql`${attendanceRecords.version} + 1`,
            updatedAt: sql`CURRENT_TIMESTAMP(6)`,
          })
          .where(inArray(attendanceRecords.id, recordIdsToReset));
      }
    } else if (existing.status === 'approved' && existing.startDate <= today && existing.endDate >= today) {
      const otherApprovedLeaves = await tx
        .select({ id: absenceRequests.id })
        .from(absenceRequests)
        .where(and(
          eq(absenceRequests.participantUserId, existing.participantUserId),
          eq(absenceRequests.status, 'approved'),
          lte(absenceRequests.startDate, today),
          gte(absenceRequests.endDate, today),
        ))
        .limit(1);

      if (!otherApprovedLeaves[0]) {
        const cancelledToday = await tx
          .select({
            sessionId: workSessions.id,
            effectiveCheckInAt: attendanceRecords.effectiveCheckInAt,
            recordStatus: attendanceRecords.status,
          })
          .from(workSessions)
          .leftJoin(attendanceRecords, eq(attendanceRecords.workSessionId, workSessions.id))
          .where(and(
            eq(workSessions.participantUserId, existing.participantUserId),
            eq(workSessions.workDate, today),
            eq(workSessions.status, 'cancelled'),
          ))
          .limit(1);

        const todayRow = cancelledToday[0];
        if (todayRow && !todayRow.effectiveCheckInAt && (todayRow.recordStatus === 'not_started' || todayRow.recordStatus === null)) {
          await tx
            .update(workSessions)
            .set({ status: 'planned', updatedAt: sql`CURRENT_TIMESTAMP(6)` })
            .where(eq(workSessions.id, todayRow.sessionId));
        }
      }
    }

    pendingAudit = {
      actorUserId: input.staffUserId,
      authorityScope: 'staff_presensi',
      action: 'staff_leave_request_updated',
      entityType: 'absense_request',
      entityId: String(existing.id),
      safeChanges: {
        previousStatus: existing.status,
        nextStatus: nextDbStatus,
      },
    };

    const docRows = await tx
      .select({ mimeType: attendanceDocuments.mimeType })
      .from(attendanceDocuments)
      .where(eq(attendanceDocuments.absenseRequestId, existing.id))
      .limit(1);

    return toStaffLeaveRequestItem({
      id: existing.id,
      participantUserId: existing.participantUserId,
      participantName: existing.participantName,
      fallbackName: existing.fallbackName,
      fallbackUserName: existing.fallbackUserName,
      type: existing.type,
      startDate: existing.startDate,
      endDate: existing.endDate,
      reason: existing.reason,
      decisionReason,
      status: updated.status,
      hasDocument: Boolean(docRows[0]),
      documentMimeType: docRows[0]?.mimeType ?? null,
    });
  });

  if (pendingAudit) {
    logActivity(pendingAudit);
  }

  if (updatedItem) {
    await runDailyAttendanceCycle();
  }

  return updatedItem;
}
