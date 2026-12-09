import { afterAll, describe, expect, it } from 'vitest';
import { eq, inArray } from 'drizzle-orm';
import { db } from '../db/client.js';
import {
  absenseDecisionsInSigmaPresensi as absenceDecisions,
  absenseRequestInSigmaPresensi as absenceRequests,
  attendanceRecordsInSigmaPresensi as attendanceRecords,
  auditEventsInSigmaPresensi as auditEvents,
  pesertaInSigmaPresensi as peserta,
  placementsInSigmaPresensi as placements,
  usersInSigmaPresensi as users,
  workSessionsInSigmaPresensi as workSessions,
} from '../db/schema/schema.js';
import {
  staffLeaveListController,
  staffLeaveUpdateController,
} from '../controllers/staff/StaffLeave.controller.js';
import { formatLeaveRequestDate, toDbLeaveStatus, toUiLeaveStatus } from '../models/StaffLeaveModel.js';
import {
  createParticipantLeaveRequest,
  updateParticipantLeaveRequest,
} from '../services/PesertaLeave.service.js';
import { createStaffParticipant } from '../services/StaffParticipant.service.js';
import { jakartaToday } from '../services/accountCredentials.js';

function runController(
  handler: typeof staffLeaveListController | typeof staffLeaveUpdateController,
  options: { params?: Record<string, string>; body?: Record<string, unknown>; sessionUserId?: string },
) {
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
    const req = {
      params: options.params ?? {},
      body: options.body ?? {},
      session: { userId: options.sessionUserId ?? '1' },
    };
    Promise.resolve(handler(req as never, res as never, (err?: unknown) => {
      if (err) reject(err);
    })).catch(reject);
  });
}

describe('Staff leave requests controller, service, and Drizzle model', () => {
  const createdParticipantUserIds: number[] = [];

  afterAll(async () => {
    if (createdParticipantUserIds.length === 0) return;

    const reqRows = await db
      .select({ id: absenceRequests.id })
      .from(absenceRequests)
      .where(inArray(absenceRequests.participantUserId, createdParticipantUserIds));
    const reqIds = reqRows.map((row) => row.id);

    if (reqIds.length > 0) {
      await db.delete(absenceDecisions).where(inArray(absenceDecisions.absenseRequestId, reqIds));
      await db.delete(absenceRequests).where(inArray(absenceRequests.id, reqIds));
    }

    const sessionRows = await db
      .select({ id: workSessions.id })
      .from(workSessions)
      .where(inArray(workSessions.participantUserId, createdParticipantUserIds));
    const sessionIds = sessionRows.map((row) => row.id);
    if (sessionIds.length > 0) {
      await db.delete(attendanceRecords).where(inArray(attendanceRecords.workSessionId, sessionIds));
      await db.delete(workSessions).where(inArray(workSessions.id, sessionIds));
    }

    await db.delete(auditEvents).where(inArray(auditEvents.actorUserId, createdParticipantUserIds));
    await db.delete(placements).where(inArray(placements.participantUserId, createdParticipantUserIds));
    await db.delete(peserta).where(inArray(peserta.userId, createdParticipantUserIds));
    await db.delete(users).where(inArray(users.id, createdParticipantUserIds));
  });

  it('maps UI/DB leave statuses and single vs multi-day dates cleanly', () => {
    expect(toUiLeaveStatus('pending')).toBe('Menunggu');
    expect(toUiLeaveStatus('approved')).toBe('Disetujui');
    expect(toUiLeaveStatus('rejected')).toBe('Ditolak');
    expect(toDbLeaveStatus('Menunggu')).toBe('pending');
    expect(toDbLeaveStatus('Disetujui')).toBe('approved');
    expect(toDbLeaveStatus('Ditolak')).toBe('rejected');
    expect(formatLeaveRequestDate('2026-12-08', '2026-12-08')).toBe('2026-12-08');
    expect(formatLeaveRequestDate('2026-12-08', '2026-12-10')).toBe('2026-12-08 s/d 2026-12-10');
  });

  it('rejects invalid leave id and invalid update payload in controller', async () => {
    const badId = await runController(staffLeaveUpdateController, {
      params: { id: 'abc' },
      body: { status: 'Disetujui', reason: 'Disetujui staff' },
    });
    expect(badId.statusCode).toBe(400);
    expect(badId.payload).toMatchObject({ code: 'INVALID_LEAVE_ID' });

    const badStatus = await runController(staffLeaveUpdateController, {
      params: { id: '1' },
      body: { status: 'Batal' },
    });
    expect(badStatus.statusCode).toBe(400);
    expect(badStatus.payload).toMatchObject({ code: 'INVALID_LEAVE_UPDATE' });

    const missingRejectionReason = await runController(staffLeaveUpdateController, {
      params: { id: '1' },
      body: { status: 'Ditolak', rejectionReason: '   ' },
    });
    expect(missingRejectionReason.statusCode).toBe(400);
    expect(missingRejectionReason.payload).toMatchObject({ code: 'INVALID_LEAVE_UPDATE' });
  });

  it('lists newly submitted participant leave requests for staff and updates approval atomically', async () => {
    const staffRow = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.role, 'staff_presensi'))
      .limit(1);
    if (!staffRow[0]) return;

    const staffId = String(staffRow[0].id);
    const today = jakartaToday();
    const createdParticipant = await createStaffParticipant(staffId, {
      name: 'Peserta Uji Staff Leave',
      email: `staff-leave-${Date.now()}@sigma.test`,
      phone: '081234567890',
      institutionType: 'Sekolah',
      institutionName: 'SMK Sigma Uji',
      programType: 'PKL',
      startDate: today,
      endDate: today,
    });
    expect(createdParticipant).toBeTruthy();
    const participantUserId = Number(createdParticipant!.participant_user_id);
    createdParticipantUserIds.push(participantUserId);

    const submitted = await createParticipantLeaveRequest({
      participantUserId,
      type: 'Izin',
      startDate: today,
      endDate: today,
      reason: 'Izin keperluan keluarga uji coba',
    });

    const listResult = await runController(staffLeaveListController, { sessionUserId: staffId });
    expect(listResult.statusCode).toBe(200);
    const listBody = listResult.payload as { requests: Array<Record<string, unknown>> };
    const matched = listBody.requests.find((item) => item.id === submitted.id);
    expect(matched).toMatchObject({
      id: submitted.id,
      participant_name: 'Peserta Uji Staff Leave',
      leave_type: 'Izin',
      request_date: today,
      reason: 'Izin keperluan keluarga uji coba',
      status: 'Menunggu',
    });

    const editedByPeserta = await updateParticipantLeaveRequest({
      participantUserId,
      leaveId: Number(submitted.id),
      type: 'Sakit',
      reason: 'Perlu istirahat karena demam',
    });
    expect(editedByPeserta).toMatchObject({
      id: submitted.id,
      type: 'Sakit',
      reason: 'Perlu istirahat karena demam',
      status: 'pending',
    });

    const rejectResult = await runController(staffLeaveUpdateController, {
      params: { id: submitted.id },
      body: { status: 'Ditolak', rejectionReason: 'Surat keterangan dokter belum dilampirkan' },
      sessionUserId: staffId,
    });
    expect(rejectResult.statusCode).toBe(200);
    expect(rejectResult.payload).toMatchObject({
      request: {
        id: submitted.id,
        status: 'Ditolak',
        reason: 'Perlu istirahat karena demam',
        decision_reason: 'Surat keterangan dokter belum dilampirkan',
      },
    });

    const updateResult = await runController(staffLeaveUpdateController, {
      params: { id: submitted.id },
      body: { status: 'Disetujui' },
      sessionUserId: staffId,
    });
    expect(updateResult.statusCode).toBe(200);
    expect(updateResult.payload).toMatchObject({
      request: {
        id: submitted.id,
        status: 'Disetujui',
        reason: 'Perlu istirahat karena demam',
        decision_reason: 'Disetujui oleh Staff Presensi',
      },
    });

    await expect(updateParticipantLeaveRequest({
      participantUserId,
      leaveId: Number(submitted.id),
      type: 'Izin',
      reason: 'Tidak boleh edit setelah disetujui',
    })).rejects.toMatchObject({ code: 'LEAVE_NOT_EDITABLE' });

    const decisionRows = await db
      .select({ decision: absenceDecisions.decision, reason: absenceDecisions.reason })
      .from(absenceDecisions)
      .where(eq(absenceDecisions.absenseRequestId, Number(submitted.id)));
    expect(decisionRows).toEqual(expect.arrayContaining([
      { decision: 'rejected', reason: 'Surat keterangan dokter belum dilampirkan' },
      { decision: 'approved', reason: 'Disetujui oleh Staff Presensi' },
    ]));

    const missingResult = await runController(staffLeaveUpdateController, {
      params: { id: '999999999' },
      body: { status: 'Ditolak', rejectionReason: 'Tidak ditemukan' },
      sessionUserId: staffId,
    });
    expect(missingResult.statusCode).toBe(404);
    expect(missingResult.payload).toMatchObject({ code: 'LEAVE_REQUEST_NOT_FOUND' });
  });
});
