import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import { db } from '../db/client.js';
import {
  absenseDecisionsInSigmaPresensi as absenceDecisions,
  absenseRequestInSigmaPresensi as absenceRequests,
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
    const decisionRows = await db
      .select({
        absenseRequestId: absenceDecisions.absenseRequestId,
        reason: absenceDecisions.reason,
      })
      .from(absenceDecisions)
      .where(inArray(absenceDecisions.absenseRequestId, requestIds))
      .orderBy(desc(absenceDecisions.decidedAt), desc(absenceDecisions.id));

    const latestDecisionByRequest = new Map<number, string>();
    for (const decision of decisionRows) {
      if (!latestDecisionByRequest.has(decision.absenseRequestId)) {
        latestDecisionByRequest.set(decision.absenseRequestId, decision.reason);
      }
    }

    return rows.map((row) => toStaffLeaveRequestItem({
      ...row,
      decisionReason: row.status === 'pending' ? null : (latestDecisionByRequest.get(row.id) ?? null),
    }));
  },
};
