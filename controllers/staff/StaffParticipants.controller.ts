import type { RequestHandler } from 'express';
import { z } from 'zod';
import { PESERTA_DIVISI_VALUES } from '../../db/schema/schema.js';
import { normalizeIndonesianMobilePhone } from '../../services/phone.js';
import { runDailyAttendanceCycle } from '../../services/DailyWorkSession.service.js';
import { createStaffParticipant, findStaffParticipant, listStaffParticipants, removeStaffParticipant, updateStaffParticipant } from '../../services/StaffParticipant.service.js';

const PHONE_VALIDATION_MESSAGE = 'Nomor telepon seluler Indonesia harus valid (contoh: 0858823450921 atau +62858823450921).';

const indonesianMobileSchema = z.string().trim().min(6, PHONE_VALIDATION_MESSAGE).max(32, PHONE_VALIDATION_MESSAGE).transform((value, context) => {
  const normalized = normalizeIndonesianMobilePhone(value);
  if (!normalized) {
    context.addIssue({ code: 'custom', message: PHONE_VALIDATION_MESSAGE });
    return z.NEVER;
  }
  return normalized;
});

const idSchema = z.string().regex(/^\d+$/, 'ID penempatan tidak valid');
const participantBaseSchema = z.object({
  name: z.string().trim().min(2).max(150),
  email: z.string().trim().min(1, 'Email peserta wajib diisi').email('Format email peserta tidak valid').max(254, 'Email maksimal 254 karakter'),
  phone: indonesianMobileSchema,
  institutionType: z.enum(['Sekolah', 'Perguruan Tinggi']),
  institutionName: z.string().trim().min(2).max(200),
  jurusan: z.string().trim().max(150, 'Jurusan maksimal 150 karakter').nullish(),
  divisi: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? null : typeof value === 'string' ? value.trim() : value),
    z.enum(PESERTA_DIVISI_VALUES, { message: 'Pilihan divisi tidak valid' }).nullish(),
  ),
  programType: z.enum(['PKL', 'Magang/Kerja Praktik']),
  startDate: z.string().date(),
  endDate: z.string().date(),
  userName: z.string().trim().min(3).max(120).regex(/^[a-zA-Z0-9._-]+$/).optional(),
});

function validateCrossFields(
  value: { institutionType?: 'Sekolah' | 'Perguruan Tinggi'; programType?: 'PKL' | 'Magang/Kerja Praktik'; startDate?: string; endDate?: string },
  addIssue: (issue: { code: 'custom'; path: PropertyKey[]; message: string }) => void,
) {
  if (value.institutionType === 'Sekolah' && value.programType && value.programType !== 'PKL') addIssue({ code: 'custom', path: ['programType'], message: 'Sekolah hanya dapat menggunakan PKL' });
  if (value.institutionType === 'Perguruan Tinggi' && value.programType && value.programType !== 'Magang/Kerja Praktik') addIssue({ code: 'custom', path: ['programType'], message: 'Perguruan Tinggi hanya dapat menggunakan Magang/Kerja Praktik' });
  if (value.startDate && value.endDate && value.endDate < value.startDate) addIssue({ code: 'custom', path: ['endDate'], message: 'Tanggal selesai tidak boleh sebelum tanggal mulai' });
}

export const participantSchema = participantBaseSchema.superRefine((value, context) => validateCrossFields(value, (issue) => context.addIssue(issue)));
export const participantPatchSchema = participantBaseSchema.partial().superRefine((value, context) => validateCrossFields(value, (issue) => context.addIssue(issue)));

function firstValidationMessage(error: z.ZodError): string {
  const flattened = error.flatten().fieldErrors as Record<string, string[] | undefined>;
  if (flattened.email?.[0]) return flattened.email[0];
  if (flattened.phone?.[0]) return flattened.phone[0];
  if (flattened.jurusan?.[0]) return flattened.jurusan[0];
  if (flattened.divisi?.[0]) return flattened.divisi[0];
  return 'Data peserta tidak valid';
}

function mapError(error: unknown, response: Parameters<RequestHandler>[1]): boolean {
  const code = typeof error === 'object' && error !== null && 'code' in error ? (error as { code?: string }).code : undefined;
  if (code === 'INVALID_PARTICIPANT_EMAIL') { response.status(400).json({ code, message: 'Email peserta wajib diisi' }); return true; }
  if (code === 'INVALID_PHONE_NUMBER') { response.status(400).json({ code, message: PHONE_VALIDATION_MESSAGE }); return true; }
  if (code === 'PARTICIPANT_EMAIL_EXISTS') { response.status(409).json({ code, message: 'Email peserta sudah digunakan' }); return true; }
  if (code === 'PARTICIPANT_USERNAME_EXISTS') { response.status(409).json({ code, message: 'Username peserta sudah digunakan' }); return true; }
  return false;
}

export const staffParticipantsController: RequestHandler = async (request, response, next) => {
  try {
    const rows = await listStaffParticipants(request.session.userId!);
    response.json({ participants: rows });
  } catch (error) { next(error); }
};

export const staffParticipantDetailController: RequestHandler = async (request, response, next) => {
  try {
    const id = idSchema.safeParse(request.params.id);
    if (!id.success) { response.status(400).json({ code: 'INVALID_PARTICIPANT_ID', message: 'ID penempatan tidak valid' }); return; }
    const participant = await findStaffParticipant(request.session.userId!, id.data);
    if (!participant) { response.status(404).json({ code: 'PARTICIPANT_NOT_FOUND', message: 'Peserta tidak ditemukan' }); return; }
    response.json({ participant });
  } catch (error) { next(error); }
};

export const staffParticipantCreateController: RequestHandler = async (request, response, next) => {
  try {
    const input = participantSchema.safeParse(request.body);
    if (!input.success) { response.status(400).json({ code: 'INVALID_PARTICIPANT_INPUT', message: firstValidationMessage(input.error), details: input.error.flatten().fieldErrors }); return; }
    const participant = await createStaffParticipant(request.session.userId!, input.data);
    await runDailyAttendanceCycle();
    response.status(201).json({ participant, account: { username: participant?.user_name } });
  } catch (error) { if (!mapError(error, response)) next(error); }
};

export const staffParticipantUpdateController: RequestHandler = async (request, response, next) => {
  try {
    const id = idSchema.safeParse(request.params.id);
    const input = participantSchema.safeParse(request.body);
    if (!id.success) { response.status(400).json({ code: 'INVALID_PARTICIPANT_ID', message: 'ID penempatan tidak valid' }); return; }
    if (!input.success) { response.status(400).json({ code: 'INVALID_PARTICIPANT_INPUT', message: firstValidationMessage(input.error), details: input.error.flatten().fieldErrors }); return; }
    const participant = await updateStaffParticipant(request.session.userId!, id.data, input.data);
    if (!participant) { response.status(404).json({ code: 'PARTICIPANT_NOT_FOUND', message: 'Peserta tidak ditemukan' }); return; }
    await runDailyAttendanceCycle();
    response.json({ participant });
  } catch (error) { if (!mapError(error, response)) next(error); }
};

export const staffParticipantPatchController: RequestHandler = async (request, response, next) => {
  try {
    const id = idSchema.safeParse(request.params.id);
    const input = participantPatchSchema.safeParse(request.body);
    if (!id.success) { response.status(400).json({ code: 'INVALID_PARTICIPANT_ID', message: 'ID penempatan tidak valid' }); return; }
    if (!input.success) { response.status(400).json({ code: 'INVALID_PARTICIPANT_INPUT', message: firstValidationMessage(input.error), details: input.error.flatten().fieldErrors }); return; }
    const participant = await updateStaffParticipant(request.session.userId!, id.data, input.data);
    if (!participant) { response.status(404).json({ code: 'PARTICIPANT_NOT_FOUND', message: 'Peserta tidak ditemukan' }); return; }
    await runDailyAttendanceCycle();
    response.json({ participant });
  } catch (error) { if (!mapError(error, response)) next(error); }
};

export const staffParticipantDeleteController: RequestHandler = async (request, response, next) => {
  try {
    const id = idSchema.safeParse(request.params.id);
    if (!id.success) { response.status(400).json({ code: 'INVALID_PARTICIPANT_ID', message: 'ID penempatan tidak valid' }); return; }
    if (!await removeStaffParticipant(request.session.userId!, id.data)) { response.status(404).json({ code: 'PARTICIPANT_NOT_FOUND', message: 'Peserta tidak ditemukan' }); return; }
    response.status(204).send();
  } catch (error) { next(error); }
};
