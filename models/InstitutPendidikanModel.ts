import { and, desc, eq, isNull, type SQL } from 'drizzle-orm';
import { db } from '../db/client.js';
import { institutPendidikanInSigmaPresensiTable as institutions, usersInSigmaPresensi as users } from '../db/schema/schema.js';

export type InstitutionType = 'Sekolah' | 'Perguruan Tinggi';
export type InstitutionStatus = 'Aktif' | 'Non Aktif';

export function normalizeInstitutionName(value: string): string {
  return value.normalize('NFKC').replace(/\s+/g, ' ').trim();
}

export type InstitutionRow = {
  id: string;
  name: string;
  type: InstitutionType;
  status: InstitutionStatus;
  owner: string;
  ownerId: string;
  createdAt: Date;
};

type InstitutionQueryRow = {
  id: number;
  name: string;
  type: InstitutionType;
  status: InstitutionStatus;
  owner: string;
  ownerId: number;
  createdAt: string;
};

const selection = {
  id: institutions.id,
  name: institutions.namaInstitut,
  type: institutions.jenisInstitut,
  status: institutions.status,
  owner: users.userName,
  ownerId: institutions.createdBy,
  createdAt: institutions.createdAt,
};

const toRow = (record: InstitutionQueryRow): InstitutionRow => ({
  id: String(record.id),
  name: record.name,
  type: record.type,
  status: record.status,
  owner: record.owner,
  ownerId: String(record.ownerId),
  createdAt: new Date(record.createdAt),
});

const baseQuery = (condition?: SQL) => db
  .select(selection)
  .from(institutions)
  .innerJoin(users, eq(users.id, institutions.createdBy))
  .where(and(isNull(institutions.deletedAt), condition));

export const InstitutPendidikanModel = {
  async findForStaff(staffUserId: string): Promise<InstitutionRow[]> {
    const rows = await baseQuery(eq(institutions.createdBy, Number(staffUserId))).orderBy(desc(institutions.createdAt));
    return rows.map((row) => toRow(row as InstitutionQueryRow));
  },

  async create(input: { name: string; type: InstitutionType; status: InstitutionStatus; ownerId: string }): Promise<InstitutionRow> {
    const result = await db
      .insert(institutions)
      .values({
        namaInstitut: normalizeInstitutionName(input.name),
        jenisInstitut: input.type,
        status: input.status,
        createdBy: Number(input.ownerId),
      })
      .returning({ id: institutions.id });
    const created = result[0];
    if (!created) throw new Error('INSTITUTION_CREATE_FAILED');
    const record = await baseQuery(and(
      eq(institutions.id, created.id),
      eq(institutions.createdBy, Number(input.ownerId)),
    ));
    if (!record[0]) throw new Error('INSTITUTION_CREATE_FAILED');
    return toRow(record[0] as InstitutionQueryRow);
  },

  async update(id: string, ownerId: string, input: { name: string; type: InstitutionType; status: InstitutionStatus }): Promise<InstitutionRow | null> {
    const result = await db
      .update(institutions)
      .set({ namaInstitut: normalizeInstitutionName(input.name), jenisInstitut: input.type, status: input.status, updatedAt: new Date().toISOString() })
      .where(and(
        eq(institutions.id, Number(id)),
        eq(institutions.createdBy, Number(ownerId)),
        isNull(institutions.deletedAt),
      ))
      .returning({ id: institutions.id });
    if (!result[0]) return null;
    const record = await baseQuery(and(
      eq(institutions.id, result[0].id),
      eq(institutions.createdBy, Number(ownerId)),
    ));
    return record[0] ? toRow(record[0] as InstitutionQueryRow) : null;
  },

  async remove(id: string, ownerId: string): Promise<boolean> {
    const result = await db
      .update(institutions)
      .set({ deletedAt: new Date().toISOString(), updatedAt: new Date().toISOString() })
      .where(and(
        eq(institutions.id, Number(id)),
        eq(institutions.createdBy, Number(ownerId)),
        isNull(institutions.deletedAt),
      ))
      .returning({ id: institutions.id });
    return Boolean(result[0]);
  },
};
