import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import { db } from '../db/client.js';
import {
  absenseDecisionsInSigmaPresensi as absenceDecisions,
  absenseRequestInSigmaPresensi as absenceRequests,
  attendanceDocumentInSigmaPresensi as attendanceDocuments,
  pesertaInSigmaPresensi as peserta,
  placementsInSigmaPresensi as placements,
  usersInSigmaPresensi as users,
} from '../db/schema/schema.js';

export type StaffLeaveStatus = 'Menunggu' | 'Disetujui' | 'Ditolak';
export type DbActiveLeaveStatus = 'pending' | 'approved' | 'rejected';

export type StaffLeaveRequestItem = {
  id: string;
  participant_user_id: string;
  participant_name: string;
  leave_type: string;
  request_date: string;
  start_date: string;
  end_date: string;
  reason: string;
  decision_reason: string | null;
  status: StaffLeaveStatus;
  has_document: boolean;
  document_mime_type: string | null;
};

const ACTIVE_STAFF_REVIEW_STATUSES: DbActiveLeaveStatus[] = ['pending', 'approved', 'rejected'];

export function toUiLeaveStatus(status: string): StaffLeaveStatus {
  if (status === 'approved') return 'Disetujui';
  if (status === 'rejected') return 'Ditolak';
  return 'Menunggu';
}

export function toDbLeaveStatus(status: StaffLeaveStatus): DbActiveLeaveStatus {
  if (status === 'Disetujui') return 'approved';
  if (status === 'Ditolak') return 'rejected';
  return 'pending';
}

export function formatLeaveRequestDate(startDate: string, endDate: string): string {
  return startDate === endDate ? startDate : `${startDate} s/d ${endDate}`;
}

export function toStaffLeaveRequestItem(row: {
  id: number;
  participantUserId: number;
  participantName: string | null;
  fallbackName: string | null;
  fallbackUserName: string;
  type: string;
  startDate: string;
  endDate: string;
  reason: string;
  decisionReason?: string | null;
  status: string;
  hasDocument?: boolean;
  documentMimeType?: string | null;
}): StaffLeaveRequestItem {
  return {
    id: String(row.id),
    participant_user_id: String(row.participantUserId),
    participant_name: row.participantName || row.fallbackName || row.fallbackUserName,
    leave_type: row.type,
    request_date: formatLeaveRequestDate(row.startDate, row.endDate),
    start_date: row.startDate,
    end_date: row.endDate,
    reason: row.reason,
    decision_reason: row.decisionReason ?? null,
    status: toUiLeaveStatus(row.status),
    has_document: Boolean(row.hasDocument),
    document_mime_type: row.documentMimeType ?? null,
  };
}

export const StaffLeaveModel = {
  async listAll(): Promise<StaffLeaveRequestItem[]> {
    const scopedParticipantIds = db
      .select({ userId: placements.participantUserId })
      .from(placements)
      .where(isNull(placements.deletedAt));

    const rows = await db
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
      })
      .from(absenceRequests)
      .innerJoin(peserta, eq(peserta.userId, absenceRequests.participantUserId))
      .innerJoin(users, eq(users.id, absenceRequests.participantUserId))
      .where(and(
        inArray(absenceRequests.status, ACTIVE_STAFF_REVIEW_STATUSES),
        isNull(peserta.deletedAt),
        isNull(users.deletedAt),
        eq(users.role, 'peserta'),
        inArray(absenceRequests.participantUserId, scopedParticipantIds),
      ))
      .orderBy(desc(absenceRequests.createdAt), desc(absenceRequests.id));

    if (rows.length === 0) return [];

    const requestIds = rows.map((row) => row.id);
    const [decisionRows, documentRows] = await Promise.all([
      db
        .select({
          absenseRequestId: absenceDecisions.absenseRequestId,
          reason: absenceDecisions.reason,
        })
        .from(absenceDecisions)
        .where(inArray(absenceDecisions.absenseRequestId, requestIds))
        .orderBy(desc(absenceDecisions.decidedAt), desc(absenceDecisions.id)),
      db
        .select({
          absenseRequestId: attendanceDocuments.absenseRequestId,
          mimeType: attendanceDocuments.mimeType,
        })
        .from(attendanceDocuments)
        .where(inArray(attendanceDocuments.absenseRequestId, requestIds))
        .orderBy(desc(attendanceDocuments.createdAt), desc(attendanceDocuments.id)),
    ]);

    const latestDecisionByRequest = new Map<number, string>();
    for (const decision of decisionRows) {
      if (!latestDecisionByRequest.has(decision.absenseRequestId)) {
        latestDecisionByRequest.set(decision.absenseRequestId, decision.reason);
      }
    }

    const documentByRequest = new Map<number, string>();
    for (const doc of documentRows) {
      if (doc.absenseRequestId !== null && !documentByRequest.has(doc.absenseRequestId)) {
        documentByRequest.set(doc.absenseRequestId, doc.mimeType);
      }
    }

    return rows.map((row) => toStaffLeaveRequestItem({
      ...row,
      decisionReason: row.status === 'pending' ? null : (latestDecisionByRequest.get(row.id) ?? null),
      hasDocument: documentByRequest.has(row.id),
      documentMimeType: documentByRequest.get(row.id) ?? null,
    }));
  },

  async findManagedLeaveDocument(leaveId: number): Promise<{
    id: string;
    mime_type: string;
    private_storage_key: string;
  } | null> {
    const scopedParticipantIds = db
      .select({ userId: placements.participantUserId })
      .from(placements)
      .where(isNull(placements.deletedAt));

    const rows = await db
      .select({
        id: attendanceDocuments.id,
        mimeType: attendanceDocuments.mimeType,
        privateStorageKey: attendanceDocuments.privateStorageKey,
      })
      .from(attendanceDocuments)
      .innerJoin(absenceRequests, eq(absenceRequests.id, attendanceDocuments.absenseRequestId))
      .innerJoin(users, eq(users.id, absenceRequests.participantUserId))
      .where(and(
        eq(attendanceDocuments.absenseRequestId, leaveId),
        eq(users.role, 'peserta'),
        isNull(users.deletedAt),
        inArray(absenceRequests.participantUserId, scopedParticipantIds),
      ))
      .orderBy(desc(attendanceDocuments.createdAt), desc(attendanceDocuments.id))
      .limit(1);

    const row = rows[0];
    if (!row) return null;
    return {
      id: String(row.id),
      mime_type: row.mimeType,
      private_storage_key: row.privateStorageKey,
    };
  },
};
