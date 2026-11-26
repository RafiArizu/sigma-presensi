import { and, asc, desc, eq, isNull, ne, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { pesertaInSigmaPresensi as peserta, placementsInSigmaPresensi as placements, usersInSigmaPresensi as users } from '../db/schema/schema.js';
import { verifyPassword } from './password.js';
import { hashPassword } from './password.js';

const defaultParticipantPassword = 'prakerin@vt.net';

function jakartaToday() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date()); }

type ParticipantInput = {
  name: string;
  email?: string | null;
  phone: string;
  institutionType: 'Sekolah' | 'Perguruan Tinggi';
  institutionName: string;
  programType: 'PKL' | 'Magang/Kerja Praktik';
  startDate: string;
  endDate: string;
  userName?: string;
};

type ParticipantRow = {
  placement_id: bigint;
  participant_user_id: number;
  user_name: string;
  email: string | null;
  participant_name: string;
  phone: string;
  institution_type: string;
  institution_name: string;
  program_type: string;
  start_date: string;
  end_date: string;
  password_hash: string | null;
  placement_status: string;
};

function usernameBase(name: string): string {
  const base = name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 120);
  return base || 'peserta';
}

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
  program_type: peserta.jenisPrakerin,
  start_date: peserta.mulaiPrakerin,
  end_date: peserta.selesaiPrakerin,
  placement_status: sql<'Aktif' | 'Selesai'>`CASE WHEN ${placements.status} = 'Aktif' AND ${peserta.mulaiPrakerin} <= ((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date) AND ${peserta.selesaiPrakerin} >= ((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date) THEN 'Aktif' ELSE 'Selesai' END`,
};

const participantWhere = (placementId: string | null, staffUserId: string) => and(
  placementId ? eq(placements.id, BigInt(placementId)) : undefined,
  eq(placements.staffUserId, Number(staffUserId)),
  isNull(placements.deletedAt),
  isNull(peserta.deletedAt),
  isNull(users.deletedAt),
  eq(users.role, 'peserta'),
);

type QueryDb = Pick<typeof db, 'select'>;

const participantQuery = (queryDb: QueryDb, staffUserId: string, placementId: string | null) => queryDb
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
  password_changed: row.password_hash ? !(await verifyPassword(row.password_hash, defaultParticipantPassword)) : false,
  participant_name: row.participant_name,
  phone: row.phone,
  institution_type: row.institution_type,
  institution_name: row.institution_name,
  program_type: row.program_type,
  start_date: row.start_date,
  end_date: row.end_date,
  placement_status: row.placement_status,
});

async function nextUsername(queryDb: QueryDb, name: string, startDate: string): Promise<string> {
  const base = `${usernameBase(name)}_${startDate.replaceAll('-', '')}`;
  for (let suffix = 0; suffix < 1000; suffix += 1) {
    const candidate = suffix === 0 ? base : `${base}_${suffix + 1}`;
    const result = await queryDb
      .select({ id: users.id })
      .from(users)
      .where(sql`lower(${users.userName}) = lower(${candidate})`)
      .limit(1);
    if (!result[0]) return candidate;
  }
  throw new Error('PARTICIPANT_USERNAME_UNAVAILABLE');
}

export async function listStaffParticipants(staffUserId: string) {
  const result = await participantQuery(db, staffUserId, null)
    .orderBy(sql`CASE WHEN ${placements.status} = 'Aktif' AND ${peserta.mulaiPrakerin} <= ((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date) AND ${peserta.selesaiPrakerin} >= ((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date) THEN 0 ELSE 1 END`, asc(peserta.namaLengkap));
  return Promise.all(result.map((row) => toParticipant(row as ParticipantRow)));
}

export async function findStaffParticipant(staffUserId: string, placementId: string) {
  const result = await participantQuery(db, staffUserId, placementId).limit(1);
  return result[0] ? await toParticipant(result[0] as ParticipantRow) : null;
}

export async function createStaffParticipant(staffUserId: string, input: ParticipantInput) {
  try {
    const placementId = await db.transaction(async (tx) => {
      const userName = await nextUsername(tx, input.name, input.startDate);
      const passwordHash = await hashPassword(defaultParticipantPassword);
      const userResult = await tx
        .insert(users)
        .values({
          userName,
          email: input.email === '' ? null : input.email ?? null,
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
        noTelp: input.phone,
        jenisInstitutPendidikan: input.institutionType,
        namaInstitutPendidikan: input.institutionName,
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

export async function updateStaffParticipant(staffUserId: string, placementId: string, input: ParticipantInput) {
  try {
    const userId = await db.transaction(async (tx) => {
      const ownership = await tx
        .select({ userId: peserta.userId })
        .from(placements)
        .innerJoin(peserta, eq(peserta.userId, placements.participantUserId))
        .where(and(
          eq(placements.id, BigInt(placementId)),
          eq(placements.staffUserId, Number(staffUserId)),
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
      await tx
        .update(users)
        .set({ ...(input.userName ? { userName: input.userName } : {}), email: input.email === '' ? null : input.email ?? null, updatedAt: sql`CURRENT_TIMESTAMP(6)` })
        .where(eq(users.id, participantUserId));
      await tx
        .update(peserta)
        .set({
          namaLengkap: input.name,
          noTelp: input.phone,
          jenisInstitutPendidikan: input.institutionType,
          namaInstitutPendidikan: input.institutionName,
          jenisPrakerin: input.programType,
          mulaiPrakerin: input.startDate,
          selesaiPrakerin: input.endDate,
          updatedAt: sql`CURRENT_TIMESTAMP(6)`,
        })
        .where(eq(peserta.userId, participantUserId));
      await tx
        .update(placements)
        .set({ status: input.startDate <= jakartaToday() && input.endDate >= jakartaToday() ? 'Aktif' : 'Selesai', updatedAt: sql`CURRENT_TIMESTAMP(6)` })
        .where(eq(placements.id, BigInt(placementId)));
      return String(participantUserId);
    });
    if (!userId) return null;
    return findStaffParticipant(staffUserId, placementId);
  } catch (error) {
    if (isDuplicateError(error)) throw Object.assign(new Error('PARTICIPANT_EMAIL_EXISTS'), { code: 'PARTICIPANT_EMAIL_EXISTS' });
    throw error;
  }
}

export async function removeStaffParticipant(staffUserId: string, placementId: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const ownership = await tx
      .select({ userId: placements.participantUserId })
      .from(placements)
      .where(and(eq(placements.id, BigInt(placementId)), eq(placements.staffUserId, Number(staffUserId)), isNull(placements.deletedAt)))
      .for('update')
      .limit(1);
    const userId = ownership[0]?.userId;
    if (!userId) return false;

    await tx
      .update(placements)
      .set({ deletedAt: sql`CURRENT_TIMESTAMP(6)`, status: 'Selesai', updatedAt: sql`CURRENT_TIMESTAMP(6)` })
      .where(and(eq(placements.id, BigInt(placementId)), eq(placements.staffUserId, Number(staffUserId))));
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

export { defaultParticipantPassword };




