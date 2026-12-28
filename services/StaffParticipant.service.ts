import crypto from 'node:crypto';
import { and, asc, desc, eq, isNull, ne, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import {
  auditEventsInSigmaPresensi as auditEvents,
  pesertaInSigmaPresensi as peserta,
  placementsInSigmaPresensi as placements,
  usersInSigmaPresensi as users,
  type PesertaDivisi,
} from '../db/schema/schema.js';
import { logActivity, type ActivityLogInput } from '../adapters/activityLogger.js';
import { verifyPassword, hashPassword } from './password.js';
import { DEFAULT_ACCOUNT_PASSWORD, generateUniqueUsername, jakartaToday, type AccountQueryDb } from './accountCredentials.js';
import { normalizeIndonesianMobilePhone } from './phone.js';

type ParticipantInput = {
  name: string;
  email: string;
  phone: string;
  institutionType: 'Sekolah' | 'Perguruan Tinggi';
  institutionName: string;
  jurusan?: string | null;
  divisi?: PesertaDivisi | null;
  programType: 'PKL' | 'Magang/Kerja Praktik';
  startDate: string;
  endDate: string;
  userName?: string;
};

type ParticipantUpdateInput = Partial<ParticipantInput>;

function requireValidParticipantEmail(email: string): string {
  const normalized = email.trim();
  if (!normalized) throw Object.assign(new Error('INVALID_PARTICIPANT_EMAIL'), { code: 'INVALID_PARTICIPANT_EMAIL' });
  return normalized;
}

function requireNormalizedIndonesianMobile(phone: string): string {
  const normalized = normalizeIndonesianMobilePhone(phone);
  if (!normalized) throw Object.assign(new Error('INVALID_PHONE_NUMBER'), { code: 'INVALID_PHONE_NUMBER' });
  return normalized;
}

function normalizeOptionalDivisi(value: PesertaDivisi | null | undefined): PesertaDivisi | null | undefined {
  if (value === undefined) return undefined;
  return value ?? null;
}

function normalizeOptionalText(value: string | null | undefined): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

type ParticipantRow = {
  placement_id: bigint;
  participant_user_id: number;
  user_name: string;
  email: string;
  participant_name: string;
  phone: string;
  institution_type: string;
  institution_name: string;
  jurusan: string | null;
  divisi: PesertaDivisi | null;
  program_type: string;
  start_date: string;
  end_date: string;
  password_hash: string | null;
  placement_status: string;
  created_at: string;
};

function isDuplicateError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && (error as { code?: string }).code === '23505';
}

const participantSelection = {
  placement_id: placements.id,
  participant_user_id: peserta.userId,
  user_name: users.userName,
  email: users.email,
  password_hash: users.passwordHash,
  participant_name: peserta.namaLengkap,
  phone: peserta.noTelp,
  institution_type: peserta.jenisInstitutPendidikan,
  institution_name: peserta.namaInstitutPendidikan,
  jurusan: peserta.jurusan,
  divisi: peserta.divisi,
  program_type: peserta.jenisPrakerin,
  start_date: peserta.mulaiPrakerin,
  end_date: peserta.selesaiPrakerin,
  placement_status: sql<'Aktif' | 'Selesai'>`CASE WHEN ${placements.status} = 'Aktif' AND ${peserta.mulaiPrakerin} <= ((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date) AND ${peserta.selesaiPrakerin} >= ((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date) THEN 'Aktif' ELSE 'Selesai' END`,
  created_at: placements.createdAt,
};

const participantWhere = (placementId: string | null, staffUserId?: string | null) => and(
  placementId ? eq(placements.id, BigInt(placementId)) : undefined,
  staffUserId ? eq(placements.staffUserId, Number(staffUserId)) : undefined,
  isNull(placements.deletedAt),
  isNull(peserta.deletedAt),
  isNull(users.deletedAt),
  eq(users.role, 'peserta'),
);

type QueryDb = AccountQueryDb;

const participantQuery = (queryDb: QueryDb, staffUserId: string | null, placementId: string | null) => queryDb
  .select(participantSelection)
  .from(placements)
  .innerJoin(peserta, eq(peserta.userId, placements.participantUserId))
  .innerJoin(users, eq(users.id, peserta.userId))
  .where(participantWhere(placementId, staffUserId));

const toParticipant = async (row: ParticipantRow) => ({
  placement_id: String(row.placement_id),
  participant_user_id: String(row.participant_user_id),
  user_name: row.user_name,
  email: row.email,
  password_changed: row.password_hash ? !(await verifyPassword(row.password_hash, DEFAULT_ACCOUNT_PASSWORD)) : false,
  participant_name: row.participant_name,
  phone: row.phone,
  institution_type: row.institution_type,
  institution_name: row.institution_name,
  jurusan: row.jurusan ?? null,
  divisi: row.divisi ?? null,
  program_type: row.program_type,
  start_date: row.start_date,
  end_date: row.end_date,
  placement_status: row.placement_status,
  created_at: row.created_at,
});

export async function listStaffParticipants(_staffUserId: string) {
  const result = await participantQuery(db, null, null)
    .orderBy(sql`CASE WHEN ${placements.status} = 'Aktif' AND ${peserta.mulaiPrakerin} <= ((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date) AND ${peserta.selesaiPrakerin} >= ((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date) THEN 0 ELSE 1 END`, asc(peserta.namaLengkap));
  return Promise.all(result.map((row) => toParticipant(row as ParticipantRow)));
}

export async function findStaffParticipant(_staffUserId: string, placementId: string) {
  const result = await participantQuery(db, null, placementId).limit(1);
  return result[0] ? await toParticipant(result[0] as ParticipantRow) : null;
}

export async function createStaffParticipant(staffUserId: string, input: ParticipantInput) {
  const normalizedEmail = requireValidParticipantEmail(input.email);
  const normalizedPhone = requireNormalizedIndonesianMobile(input.phone);
  try {
    const placementId = await db.transaction(async (tx) => {
      const userName = await generateUniqueUsername(tx, input.name, jakartaToday(), 'peserta');
      const passwordHash = await hashPassword(DEFAULT_ACCOUNT_PASSWORD);
      const userResult = await tx
        .insert(users)
        .values({
          userName,
          email: normalizedEmail,
          passwordHash,
          role: 'peserta',
          status: 'active',
        })
        .returning({ id: users.id });
      const user = userResult[0];
      if (!user) throw new Error('PARTICIPANT_USER_CREATE_FAILED');

      await tx.insert(peserta).values({
        userId: user.id,
        namaLengkap: input.name,
        noTelp: normalizedPhone,
        jenisInstitutPendidikan: input.institutionType,
        namaInstitutPendidikan: input.institutionName,
        jurusan: normalizeOptionalText(input.jurusan) ?? null,
        divisi: normalizeOptionalDivisi(input.divisi) ?? null,
        jenisPrakerin: input.programType,
        mulaiPrakerin: input.startDate,
        selesaiPrakerin: input.endDate,
      });
      const placementResult = await tx
        .insert(placements)
        .values({ participantUserId: user.id, staffUserId: Number(staffUserId), status: input.startDate <= jakartaToday() && input.endDate >= jakartaToday() ? 'Aktif' : 'Selesai' })
        .returning({ id: placements.id });
      const placement = placementResult[0];
      if (!placement) throw new Error('PARTICIPANT_PLACEMENT_CREATE_FAILED');
      return String(placement.id);
    });
    return findStaffParticipant(staffUserId, placementId);
  } catch (error) {
    if (isDuplicateError(error)) throw Object.assign(new Error('PARTICIPANT_EMAIL_EXISTS'), { code: 'PARTICIPANT_EMAIL_EXISTS' });
    throw error;
  }
}

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return date.toISOString().slice(0, 10);
}

export async function updateStaffParticipant(staffUserId: string, placementId: string, input: ParticipantUpdateInput) {
  const normalizedEmail = input.email !== undefined ? requireValidParticipantEmail(input.email) : undefined;
  const normalizedPhone = input.phone !== undefined ? requireNormalizedIndonesianMobile(input.phone) : undefined;
  try {
    let pendingReactivationAudit: ActivityLogInput | null = null;
    const userId = await db.transaction(async (tx) => {
      const ownership = await tx
        .select({
          userId: peserta.userId,
          startDate: peserta.mulaiPrakerin,
          endDate: peserta.selesaiPrakerin,
          placementStatus: placements.status,
        })
        .from(placements)
        .innerJoin(peserta, eq(peserta.userId, placements.participantUserId))
        .where(and(
          eq(placements.id, BigInt(placementId)),
          isNull(placements.deletedAt),
          isNull(peserta.deletedAt),
        ))
        .for('update')
        .limit(1);
      const row = ownership[0];
      if (!row) return null;
      const participantUserId = row.userId;
      if (input.userName) {
        const usernameExists = await tx
          .select({ id: users.id })
          .from(users)
          .where(and(sql`lower(${users.userName}) = lower(${input.userName})`, ne(users.id, participantUserId), isNull(users.deletedAt)))
          .limit(1);
        if (usernameExists[0]) throw Object.assign(new Error('PARTICIPANT_USERNAME_EXISTS'), { code: 'PARTICIPANT_USERNAME_EXISTS' });
      }
      if (input.userName !== undefined || normalizedEmail !== undefined) {
        await tx
          .update(users)
          .set({
            ...(input.userName !== undefined ? { userName: input.userName } : {}),
            ...(normalizedEmail !== undefined ? { email: normalizedEmail } : {}),
            updatedAt: sql`CURRENT_TIMESTAMP(6)`,
          })
          .where(eq(users.id, participantUserId));
      }
      const nextStartDate = input.startDate ?? row.startDate;
      const nextEndDate = input.endDate ?? row.endDate;
      const today = jakartaToday();
      const nextPlacementStatus: 'Aktif' | 'Selesai' = nextStartDate <= today && nextEndDate >= today ? 'Aktif' : 'Selesai';
      await tx
        .update(peserta)
        .set({
          ...(input.name !== undefined ? { namaLengkap: input.name } : {}),
          ...(normalizedPhone !== undefined ? { noTelp: normalizedPhone } : {}),
          ...(input.institutionType !== undefined ? { jenisInstitutPendidikan: input.institutionType } : {}),
          ...(input.institutionName !== undefined ? { namaInstitutPendidikan: input.institutionName } : {}),
          ...(input.jurusan !== undefined ? { jurusan: normalizeOptionalText(input.jurusan) ?? null } : {}),
          ...(input.divisi !== undefined ? { divisi: normalizeOptionalDivisi(input.divisi) ?? null } : {}),
          ...(input.programType !== undefined ? { jenisPrakerin: input.programType } : {}),
          ...(input.startDate !== undefined ? { mulaiPrakerin: input.startDate } : {}),
          ...(input.endDate !== undefined ? { selesaiPrakerin: input.endDate } : {}),
          updatedAt: sql`CURRENT_TIMESTAMP(6)`,
        })
        .where(eq(peserta.userId, participantUserId));
      await tx
        .update(placements)
        .set({ status: nextPlacementStatus, updatedAt: sql`CURRENT_TIMESTAMP(6)` })
        .where(eq(placements.id, BigInt(placementId)));

      if ((row.endDate < today || row.placementStatus === 'Selesai') && nextPlacementStatus === 'Aktif' && row.endDate < nextEndDate) {
        const inactiveFrom = shiftIsoDate(row.endDate, 1);
        if (inactiveFrom < today) {
          const reactivatedPayload: ActivityLogInput = {
            actorUserId: /^\d+$/.test(staffUserId) ? Number(staffUserId) : null,
            authorityScope: 'staff_participants',
            action: 'participant_period_reactivated',
            entityType: 'participant_account',
            entityId: String(participantUserId),
            requestId: crypto.randomUUID(),
            safeChanges: {
              previousEndDate: row.endDate,
              nextEndDate,
              inactiveFrom,
              reactivatedAt: today,
            },
          };
          // Kept in PostgreSQL because attendance calendar queries participant_account history for active/inactive intervals.
          await tx.insert(auditEvents).values({
            actorUserId: reactivatedPayload.actorUserId,
            authorityScope: reactivatedPayload.authorityScope,
            action: reactivatedPayload.action,
            entityType: reactivatedPayload.entityType,
            entityId: reactivatedPayload.entityId,
            requestId: reactivatedPayload.requestId!,
            safeChanges: reactivatedPayload.safeChanges,
          });
          pendingReactivationAudit = reactivatedPayload;
        }
      }
      return String(participantUserId);
    });
    if (pendingReactivationAudit) {
      logActivity(pendingReactivationAudit);
    }
    if (!userId) return null;
    return findStaffParticipant(staffUserId, placementId);
  } catch (error) {
    if (isDuplicateError(error)) throw Object.assign(new Error('PARTICIPANT_EMAIL_EXISTS'), { code: 'PARTICIPANT_EMAIL_EXISTS' });
    throw error;
  }
}

export async function removeStaffParticipant(_staffUserId: string, placementId: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const ownership = await tx
      .select({ userId: placements.participantUserId })
      .from(placements)
      .where(and(eq(placements.id, BigInt(placementId)), isNull(placements.deletedAt)))
      .for('update')
      .limit(1);
    const userId = ownership[0]?.userId;
    if (!userId) return false;

    await tx
      .update(placements)
      .set({ deletedAt: sql`CURRENT_TIMESTAMP(6)`, status: 'Selesai', updatedAt: sql`CURRENT_TIMESTAMP(6)` })
      .where(eq(placements.id, BigInt(placementId)));
    const activePlacement = await tx
      .select({ id: placements.id })
      .from(placements)
      .where(and(eq(placements.participantUserId, userId), isNull(placements.deletedAt)))
      .limit(1);
    if (!activePlacement[0]) {
      await tx.update(peserta).set({ deletedAt: sql`CURRENT_TIMESTAMP(6)`, updatedAt: sql`CURRENT_TIMESTAMP(6)` }).where(eq(peserta.userId, userId));
      await tx.update(users).set({ status: 'inactive', deletedAt: sql`CURRENT_TIMESTAMP(6)`, updatedAt: sql`CURRENT_TIMESTAMP(6)` }).where(eq(users.id, userId));
    }
    return true;
  });
}

export { DEFAULT_ACCOUNT_PASSWORD as defaultParticipantPassword };




