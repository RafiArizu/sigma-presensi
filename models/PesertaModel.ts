import { and, eq, isNull } from 'drizzle-orm';
import { db } from '../db/client.js';
import { pesertaInSigmaPresensi as peserta, type PesertaDivisi } from '../db/schema/schema.js';

export type InstitutPendidikan = 'Sekolah' | 'Perguruan Tinggi';
export type JenisPrakerin = 'PKL' | 'Magang/Kerja Praktik';

export interface PesertaRow {
  id: string;
  user_id: string;
  nama_lengkap: string;
  no_telp: string;
  jenis_institut_pendidikan: InstitutPendidikan;
  nama_institut_pendidikan: string;
  jurusan: string | null;
  divisi: PesertaDivisi | null;
  jenis_prakerin: JenisPrakerin;
  mulai_prakerin: string;
  selesai_prakerin: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

type PesertaQueryRow = {
  id: number;
  user_id: number;
  nama_lengkap: string;
  no_telp: string;
  jenis_institut_pendidikan: string;
  nama_institut_pendidikan: string;
  jurusan: string | null;
  divisi: PesertaDivisi | null;
  jenis_prakerin: string;
  mulai_prakerin: string;
  selesai_prakerin: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};

const pesertaSelection = {
  id: peserta.id,
  user_id: peserta.userId,
  nama_lengkap: peserta.namaLengkap,
  no_telp: peserta.noTelp,
  jenis_institut_pendidikan: peserta.jenisInstitutPendidikan,
  nama_institut_pendidikan: peserta.namaInstitutPendidikan,
  jurusan: peserta.jurusan,
  divisi: peserta.divisi,
  jenis_prakerin: peserta.jenisPrakerin,
  mulai_prakerin: peserta.mulaiPrakerin,
  selesai_prakerin: peserta.selesaiPrakerin,
  created_at: peserta.createdAt,
  updated_at: peserta.updatedAt,
  deleted_at: peserta.deletedAt,
};

const toPesertaRow = (participant: PesertaQueryRow): PesertaRow => ({
  id: String(participant.id),
  user_id: String(participant.user_id),
  nama_lengkap: participant.nama_lengkap,
  no_telp: participant.no_telp,
  jenis_institut_pendidikan: participant.jenis_institut_pendidikan as InstitutPendidikan,
  nama_institut_pendidikan: participant.nama_institut_pendidikan,
  jurusan: participant.jurusan,
  divisi: participant.divisi,
  jenis_prakerin: participant.jenis_prakerin as JenisPrakerin,
  mulai_prakerin: participant.mulai_prakerin,
  selesai_prakerin: participant.selesai_prakerin,
  created_at: participant.created_at,
  updated_at: participant.updated_at,
  deleted_at: participant.deleted_at,
});

export const PesertaModel = {
  async findById(id: string): Promise<PesertaRow | null> {
    const result = await db
      .select(pesertaSelection)
      .from(peserta)
      .where(and(eq(peserta.id, Number(id)), isNull(peserta.deletedAt)))
      .limit(1);
    return result[0] ? toPesertaRow(result[0] as PesertaQueryRow) : null;
  },

  async findByUserId(userId: string): Promise<PesertaRow | null> {
    const result = await db
      .select(pesertaSelection)
      .from(peserta)
      .where(and(eq(peserta.userId, Number(userId)), isNull(peserta.deletedAt)))
      .limit(1);
    return result[0] ? toPesertaRow(result[0] as PesertaQueryRow) : null;
  },

  async create(input: Omit<PesertaRow, 'id' | 'created_at' | 'updated_at' | 'deleted_at'>): Promise<PesertaRow> {
    const result = await db
      .insert(peserta)
      .values({
        userId: Number(input.user_id),
        namaLengkap: input.nama_lengkap,
        noTelp: input.no_telp,
        jenisInstitutPendidikan: input.jenis_institut_pendidikan,
        namaInstitutPendidikan: input.nama_institut_pendidikan,
        jurusan: input.jurusan ?? null,
        divisi: input.divisi ?? null,
        jenisPrakerin: input.jenis_prakerin,
        mulaiPrakerin: input.mulai_prakerin,
        selesaiPrakerin: input.selesai_prakerin,
      })
      .returning(pesertaSelection);
    const participant = result[0];
    if (!participant) throw new Error('PESERTA_CREATE_FAILED');
    return toPesertaRow(participant as PesertaQueryRow);
  },
};
