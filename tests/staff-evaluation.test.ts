import fs from 'node:fs/promises';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { and, eq, inArray } from 'drizzle-orm';
import { flushActivityLogs, getActivityLogFilePath } from '../adapters/activityLogger.js';
import { pool } from '../config/database.js';
import { db } from '../db/client.js';
import {
  attendanceRecordsInSigmaPresensi as attendanceRecords,
  auditEventsInSigmaPresensi as auditEvents,
  participantEvaluationsInSigmaPresensi as participantEvaluations,
  pesertaInSigmaPresensi as peserta,
  placementsInSigmaPresensi as placements,
  usersInSigmaPresensi as users,
  workSessionsInSigmaPresensi as workSessions,
} from '../db/schema/schema.js';
import {
  staffEvaluationCreateController,
  staffEvaluationDeleteController,
  staffEvaluationsListController,
  staffEvaluationSuggestController,
  staffEvaluationUpdateController,
} from '../controllers/staff/StaffEvaluation.controller.js';
import { requireRole } from '../middlewares/auth.middleware.js';
import { UserModel } from '../models/UserModel.js';
import {
  computeAverageScore,
  suggestAttendanceAndDisciplineScores,
} from '../models/StaffEvaluationModel.js';
import { healthRouter } from '../routes/health.routes.js';
import { jakartaToday } from '../services/accountCredentials.js';
import { createStaffParticipant, updateStaffParticipant } from '../services/StaffParticipant.service.js';

function runController(
  handler:
    | typeof staffEvaluationsListController
    | typeof staffEvaluationSuggestController
    | typeof staffEvaluationCreateController
    | typeof staffEvaluationUpdateController
    | typeof staffEvaluationDeleteController,
  options: {
    userId: string;
    params?: Record<string, string>;
    query?: Record<string, unknown>;
    body?: Record<string, unknown>;
  },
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
      send(data?: unknown) {
        resolve({ statusCode, payload: data });
        return this;
      },
    };
    Promise.resolve(
      handler(
        {
          session: { userId: options.userId },
          params: options.params ?? {},
          query: options.query ?? {},
          body: options.body ?? {},
        } as never,
        res as never,
        (err?: unknown) => {
          if (err) reject(err);
        },
      ),
    ).catch(reject);
  });
}

describe('Staff participant evaluations & jurusan/divisi profile fields', () => {
  const createdEvaluationIds: number[] = [];
  const createdPlacementIds: string[] = [];
  const createdUserIds: number[] = [];

  afterAll(async () => {
    if (createdEvaluationIds.length > 0) {
      await db.delete(participantEvaluations).where(inArray(participantEvaluations.id, createdEvaluationIds));
      await db.delete(auditEvents).where(inArray(auditEvents.entityId, createdEvaluationIds.map(String)));
    }
    if (createdUserIds.length > 0) {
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

  it('computes average_score and attendance/discipline suggestions accurately across threshold boundaries', () => {
    expect(
      computeAverageScore({
        kehadiran: 5,
        disiplin: 4,
        skill_teknis: 5,
        komunikasi: 4,
        inisiatif: 4,
        kerjasama: 5,
        problem_solving: 4,
        sikap_kerja: 5,
        hasil_kerja: 5,
      }),
    ).toBe('4.56');

    expect(suggestAttendanceAndDisciplineScores({ totalSessions: 0, presentDays: 0, onTimeDays: 0 })).toEqual({
      attendanceRate: null,
      onTimeRate: null,
      suggestedKehadiran: 3,
      suggestedDisiplin: 3,
    });
    expect(suggestAttendanceAndDisciplineScores({ totalSessions: 20, presentDays: 19, onTimeDays: 18 })).toEqual({
      attendanceRate: 95,
      onTimeRate: 95,
      suggestedKehadiran: 5,
      suggestedDisiplin: 5,
    });
    expect(suggestAttendanceAndDisciplineScores({ totalSessions: 20, presentDays: 17, onTimeDays: 12 })).toEqual({
      attendanceRate: 85,
      onTimeRate: 71,
      suggestedKehadiran: 4,
      suggestedDisiplin: 3,
    });
    expect(suggestAttendanceAndDisciplineScores({ totalSessions: 20, presentDays: 10, onTimeDays: 4 })).toEqual({
      attendanceRate: 50,
      onTimeRate: 40,
      suggestedKehadiran: 1,
      suggestedDisiplin: 1,
    });
  });

  it('enforces staff_presensi-only RBAC routes and rejects invalid score scales (1-5) or missing periodic month', async () => {
    const stack = (healthRouter as unknown as { stack: Array<{ route?: { path?: string; methods?: Record<string, boolean> } }> }).stack;
    const paths = stack.filter((layer) => layer.route?.path).map((layer) => layer.route!.path);
    expect(paths).toContain('/staff/evaluations');
    expect(paths).toContain('/staff/evaluations/suggest');
    expect(paths).toContain('/staff/evaluations/:id');
    expect(paths.some((routePath) => routePath?.includes('/peserta/evaluations'))).toBe(false);

    let deniedStatus = 200;
    const findUserSpy = vi.spyOn(UserModel, 'findById').mockResolvedValueOnce({
      id: '1',
      role: 'peserta',
      status: 'active',
    } as never);
    const denyMiddleware = requireRole('staff_presensi');
    await denyMiddleware(
      { session: { userId: '1' } } as never,
      {
        status(code: number) {
          deniedStatus = code;
          return this;
        },
        json() {
          return this;
        },
      } as never,
      () => {},
    );
    findUserSpy.mockRestore();
    expect(deniedStatus).toBe(403);

    const outOfRange = await runController(staffEvaluationCreateController, {
      userId: '1',
      body: {
        placementId: '1',
        evaluationType: 'final',
        kehadiran: 6,
        disiplin: 5,
        skill_teknis: 5,
        komunikasi: 5,
        inisiatif: 5,
        kerjasama: 5,
        problem_solving: 5,
        sikap_kerja: 5,
        hasil_kerja: 5,
      },
    });
    expect(outOfRange.statusCode).toBe(400);
    expect(outOfRange.payload).toMatchObject({ code: 'INVALID_EVALUATION_INPUT' });

    const rejectPeriodic = await runController(staffEvaluationCreateController, {
      userId: '1',
      body: {
        placementId: '1',
        evaluationType: 'periodic',
        kehadiran: 4,
        disiplin: 4,
        skill_teknis: 4,
        komunikasi: 4,
        inisiatif: 4,
        kerjasama: 4,
        problem_solving: 4,
        sikap_kerja: 4,
        hasil_kerja: 4,
      },
    });
    expect(rejectPeriodic.statusCode).toBe(400);
    expect(rejectPeriodic.payload).toMatchObject({ code: 'INVALID_EVALUATION_INPUT' });
  });

  it('persists jurusan/divisi, creates final evaluations with uniqueness checks, computes suggestion, updates, and soft-deletes', async () => {
    const staffRow = await pool.query<{ id: string }>(
      "SELECT id::text AS id FROM sigma_presensi.users WHERE role = 'staff_presensi' AND deleted_at IS NULL ORDER BY id LIMIT 1",
    );
    if (!staffRow.rows[0]) return;
    const staffId = staffRow.rows[0].id;
    const today = jakartaToday();
    const currentMonth = today.slice(0, 7);

    const created = await createStaffParticipant(staffId, {
      name: 'Evaluasi Peserta Uji',
      email: `eval.test.${Date.now()}@example.com`,
      phone: '+6281234509988',
      institutionType: 'Perguruan Tinggi',
      institutionName: 'Universitas Sigma',
      jurusan: 'Teknik Informatika',
      divisi: 'NOC (Network Operational Center)',
      programType: 'Magang/Kerja Praktik',
      startDate: `${currentMonth}-01`,
      endDate: today,
    });
    expect(created).toBeTruthy();
    expect(created!.jurusan).toBe('Teknik Informatika');
    expect(created!.divisi).toBe('NOC (Network Operational Center)');
    createdPlacementIds.push(created!.placement_id);
    createdUserIds.push(Number(created!.participant_user_id));

    const updatedProfile = await updateStaffParticipant(staffId, created!.placement_id, {
      jurusan: 'Sistem Informasi',
      divisi: 'Teknisi',
    });
    expect(updatedProfile?.jurusan).toBe('Sistem Informasi');
    expect(updatedProfile?.divisi).toBe('Teknisi');

    const suggestRes = await runController(staffEvaluationSuggestController, {
      userId: staffId,
      query: { placementId: created!.placement_id, type: 'final' },
    });
    expect(suggestRes.statusCode).toBe(200);
    expect(suggestRes.payload).toMatchObject({
      suggestion: {
        suggested_kehadiran: expect.any(Number),
        suggested_disiplin: expect.any(Number),
      },
    });

    const createFinal = await runController(staffEvaluationCreateController, {
      userId: staffId,
      body: {
        placementId: created!.placement_id,
        evaluationType: 'final',
        kehadiran: 5,
        disiplin: 5,
        skill_teknis: 4,
        komunikasi: 4,
        inisiatif: 4,
        kerjasama: 5,
        problem_solving: 4,
        sikap_kerja: 5,
        hasil_kerja: 4,
        posisiSesuai: 'NOC (Network Operational Center)',
        catatan: 'Cepat beradaptasi dengan arsitektur Express dan PostgreSQL.',
      },
    });
    expect(createFinal.statusCode).toBe(201);
    const finalEval = (createFinal.payload as { evaluation: { id: string; average_score: number; jurusan: string; divisi: string; evaluation_type: string; period_month: string | null } }).evaluation;
    const finalEvalId = finalEval.id;
    createdEvaluationIds.push(Number(finalEvalId));
    expect(finalEval.average_score).toBe(4.44);
    expect(finalEval.jurusan).toBe('Sistem Informasi');
    expect(finalEval.divisi).toBe('Teknisi');
    expect(finalEval.evaluation_type).toBe('final');
    expect(finalEval.period_month).toBeNull();

    const duplicateFinal = await runController(staffEvaluationCreateController, {
      userId: staffId,
      body: {
        placementId: created!.placement_id,
        evaluationType: 'final',
        kehadiran: 3,
        disiplin: 3,
        skill_teknis: 3,
        komunikasi: 3,
        inisiatif: 3,
        kerjasama: 3,
        problem_solving: 3,
        sikap_kerja: 3,
        hasil_kerja: 3,
      },
    });
    expect(duplicateFinal.statusCode).toBe(409);
    expect(duplicateFinal.payload).toMatchObject({ code: 'DUPLICATE_EVALUATION_PERIOD' });

    const updateFinal = await runController(staffEvaluationUpdateController, {
      userId: staffId,
      params: { id: finalEvalId },
      body: {
        evaluationType: 'final',
        kehadiran: 5,
        disiplin: 5,
        skill_teknis: 5,
        komunikasi: 5,
        inisiatif: 5,
        kerjasama: 5,
        problem_solving: 5,
        sikap_kerja: 5,
        hasil_kerja: 5,
        posisiSesuai: 'Teknisi',
        catatan: 'Sangat layak dipertimbangkan untuk rekrutmen.',
      },
    });
    expect(updateFinal.statusCode).toBe(200);
    expect((updateFinal.payload as { evaluation: { average_score: number } }).evaluation.average_score).toBe(5);

    const listFinal = await runController(staffEvaluationsListController, {
      userId: staffId,
      query: { divisi: 'Teknisi', search: 'Evaluasi Peserta Uji' },
    });
    expect(listFinal.statusCode).toBe(200);
    expect((listFinal.payload as { evaluations: Array<{ id: string }> }).evaluations.some((row) => row.id === finalEvalId)).toBe(true);

    const delRes = await runController(staffEvaluationDeleteController, {
      userId: staffId,
      params: { id: finalEvalId },
    });
    expect(delRes.statusCode).toBe(204);

    await flushActivityLogs();
    const auditLogRaw = await fs.readFile(getActivityLogFilePath('audit'), 'utf8');
    const evaluationAuditEntries = auditLogRaw
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as { action?: string; entityType?: string; entityId?: string })
      .filter((entry) => entry.entityType === 'participant_evaluation' && entry.entityId === finalEvalId);
    expect(evaluationAuditEntries.map((entry) => entry.action)).toEqual(
      expect.arrayContaining(['staff_evaluation_created', 'staff_evaluation_deleted']),
    );

    const dbAuditRows = await db
      .select({ action: auditEvents.action })
      .from(auditEvents)
      .where(and(
        eq(auditEvents.entityType, 'participant_evaluation'),
        eq(auditEvents.entityId, finalEvalId),
      ));
    expect(dbAuditRows).toHaveLength(0);
  });
});
