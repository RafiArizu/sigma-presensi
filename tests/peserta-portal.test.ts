import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseValidatedPhotoDataUrl } from '../adapters/privatePhotoStorage.js';
import { MAX_DOCUMENT_BYTES, parseValidatedDocumentDataUrl } from '../adapters/privateDocumentStorage.js';
import {
  pesertaLeaveCreateController,
  pesertaLeaveUpdateController,
  pesertaPasswordChangeController,
  pesertaProfileUpdateController,
  pesertaScheduleController,
} from '../controllers/peserta/PesertaPortal.controller.js';
import {
  formatLateDuration,
  formatLateDurationSeconds,
  pesertaCheckInController,
} from '../controllers/peserta/PesertaAttendance.controller.js';
import { PesertaPortalModel } from '../models/PesertaPortalModel.js';
import { StaffScheduleModel } from '../models/StaffScheduleModel.js';
import * as pesertaLeaveService from '../services/PesertaLeave.service.js';

afterEach(() => {
  vi.restoreAllMocks();
});

function createMockResponse() {
  const res = {
    statusCode: 200,
    payload: null as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(data: unknown) {
      this.payload = data;
      return this;
    },
  };
  return res;
}

describe('Peserta private photo adapter & controller validation', () => {
  it('validates JPEG magic bytes and rejects forged MIME headers', () => {
    const validJpegBytes = Buffer.alloc(320, 0x11);
    validJpegBytes[0] = 0xff;
    validJpegBytes[1] = 0xd8;
    validJpegBytes[2] = 0xff;

    const validDataUrl = `data:image/jpeg;base64,${validJpegBytes.toString('base64')}`;
    const parsed = parseValidatedPhotoDataUrl(validDataUrl);
    expect(parsed.mimeType).toBe('image/jpeg');
    expect(parsed.buffer.length).toBe(320);
    expect(parsed.sha256).toHaveLength(64);

    const forgedBytes = Buffer.alloc(320, 0x41);
    const forgedDataUrl = `data:image/jpeg;base64,${forgedBytes.toString('base64')}`;
    expect(() => parseValidatedPhotoDataUrl(forgedDataUrl)).toThrow(/Isi berkas foto bukti tidak valid\./);
  });

  it('rejects Cuti and short reasons in peserta leave request controller', async () => {
    const req = {
      session: { userId: '10' },
      body: { type: 'Cuti', startDate: '2026-12-01', endDate: '2026-12-01', reason: 'Perlu cuti' },
    } as never;
    const res = createMockResponse();

    await pesertaLeaveCreateController(req, res as never, (() => undefined) as never);
    expect(res.statusCode).toBe(400);
    expect((res.payload as { code: string }).code).toBe('INVALID_LEAVE_INPUT');
  });

  it('rejects mismatched password confirmation in peserta password controller', async () => {
    const req = {
      session: { userId: '10' },
      body: { currentPassword: 'oldpassword1', newPassword: 'newpassword1', confirmPassword: 'differentpassword' },
    } as never;
    const res = createMockResponse();

    await pesertaPasswordChangeController(req, res as never, (() => undefined) as never);
    expect(res.statusCode).toBe(400);
    expect((res.payload as { code: string }).code).toBe('INVALID_PASSWORD_INPUT');
  });

  it('rejects weak password without number and unique character in peserta password controller', async () => {
    const req = {
      session: { userId: '10' },
      body: { newPassword: 'PasswordTanpaSimbol', confirmPassword: 'PasswordTanpaSimbol' },
    } as never;
    const res = createMockResponse();

    await pesertaPasswordChangeController(req, res as never, (() => undefined) as never);
    expect(res.statusCode).toBe(400);
    expect((res.payload as { code: string }).code).toBe('INVALID_PASSWORD_INPUT');
  });

  it('allows first-time password change without currentPassword and forwards sessionID to revoke older sessions', async () => {
    const changeSpy = vi.spyOn(pesertaLeaveService, 'changeParticipantPassword').mockResolvedValue({ changed: true });
    const req = {
      session: { userId: '10' },
      sessionID: 'sess-current-123',
      body: { newPassword: 'PasswordBaru123#', confirmPassword: 'PasswordBaru123#' },
    } as never;
    const res = createMockResponse();

    await pesertaPasswordChangeController(req, res as never, (() => undefined) as never);
    expect(res.statusCode).toBe(200);
    expect(changeSpy).toHaveBeenCalledWith({
      participantUserId: 10,
      newPassword: 'PasswordBaru123#',
      currentSessionId: 'sess-current-123',
    });
    expect(res.payload).toEqual({ changed: true });
  });

  it('rejects missing photo or coordinates in peserta check-in controller', async () => {
    const req = {
      session: { userId: '10' },
      get: () => undefined,
      body: { photoDataUrl: 'short', latitude: 999, longitude: 107, accuracyMeters: 10 },
    } as never;
    const res = createMockResponse();

    await pesertaCheckInController(req, res as never, (() => undefined) as never);
    expect(res.statusCode).toBe(400);
    expect((res.payload as { code: string }).code).toBe('INVALID_ATTENDANCE_INPUT');
  });

  it('rejects short phone in peserta profile update controller', async () => {
    const req = {
      session: { userId: '10' },
      body: { phone: '0812' },
    } as never;
    const res = createMockResponse();

    await pesertaProfileUpdateController(req, res as never, (() => undefined) as never);
    expect(res.statusCode).toBe(400);
    expect((res.payload as { code: string }).code).toBe('INVALID_PHONE_INPUT');
  });

  it('returns 404 when participant is missing in pesertaScheduleController', async () => {
    vi.spyOn(PesertaPortalModel, 'getParticipantSchedules').mockResolvedValue(null);
    const req = { session: { userId: '99' } } as never;
    const res = createMockResponse();

    await pesertaScheduleController(req, res as never, (() => undefined) as never);
    expect(res.statusCode).toBe(404);
    expect((res.payload as { code: string }).code).toBe('PARTICIPANT_NOT_FOUND');
  });

  it('computes schedule summary counts in PesertaPortalModel.getParticipantSchedules', async () => {
    vi.spyOn(PesertaPortalModel, 'getParticipantProfile').mockResolvedValue({
      id: '10',
      full_name: 'Reza Okta',
    } as never);
    vi.spyOn(StaffScheduleModel, 'findAll').mockResolvedValue({
      activeShift: {
        id: '1',
        shift_name: 'Shift Pagi',
        shift_days: 'Senin - Sabtu',
        start_time: '08:00:00',
        end_time: '17:00:00',
        late_tolerance_minutes: 5,
        location_id: '1',
        location_name: 'Kantor Utama',
        location_address: 'Jl. Proklamasi No.10',
        is_wfa: false,
      } as never,
      schedules: [
        { id: '1', shift_name: 'Shift Pagi', shift_status: 'Aktif' },
        { id: '2', shift_name: 'Shift Sore', shift_status: 'Non Aktif' },
        { id: '3', shift_name: 'Shift Malam', shift_status: 'Non Aktif' },
      ] as never,
    });

    const result = await PesertaPortalModel.getParticipantSchedules(10);
    expect(result).not.toBeNull();
    expect(result?.summary).toEqual({ total: 3, active: 1, inactive: 2 });
    expect(result?.activeShift?.shift_name).toBe('Shift Pagi');
    expect(result?.currentMonth).toMatch(/^\d{4}-\d{2}$/);
  });

  it('validates PNG, JPEG, and PDF leave proof documents up to 5 MB and rejects forged or oversized files', () => {
    const pngBytes = Buffer.alloc(128, 0x00);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(pngBytes);
    expect(parseValidatedDocumentDataUrl(`data:image/png;base64,${pngBytes.toString('base64')}`).mimeType).toBe('image/png');

    const pdfBytes = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(120, 0x20)]);
    expect(parseValidatedDocumentDataUrl(`data:application/pdf;base64,${pdfBytes.toString('base64')}`).mimeType).toBe('application/pdf');

    const forgedPdf = Buffer.alloc(120, 0x41);
    expect(() => parseValidatedDocumentDataUrl(`data:application/pdf;base64,${forgedPdf.toString('base64')}`)).toThrow(/Isi berkas bukti tidak sesuai/);

    expect(() => parseValidatedDocumentDataUrl(`data:text/plain;base64,${Buffer.alloc(120, 0x41).toString('base64')}`)).toThrow(/Format berkas bukti harus PNG, JPEG, atau PDF/);

    const oversized = Buffer.alloc(MAX_DOCUMENT_BYTES + 1, 0x00);
    Buffer.from([0xff, 0xd8, 0xff]).copy(oversized);
    expect(() => parseValidatedDocumentDataUrl(`data:image/jpeg;base64,${oversized.toString('base64')}`)).toThrow(/Ukuran berkas bukti maksimal 5 MB/);
  });

  it('allows creating leave requests without explicit dates and forwards attachmentDataUrl', async () => {
    const pdfBytes = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(120, 0x20)]);
    const dataUrl = `data:application/pdf;base64,${pdfBytes.toString('base64')}`;
    const createSpy = vi.spyOn(pesertaLeaveService, 'createParticipantLeaveRequest').mockResolvedValue({
      id: '10',
      type: 'Sakit',
      start_date: '2026-12-08',
      end_date: '2026-12-08',
      reason: 'Demam dan perlu istirahat',
      status: 'pending',
      version: 1,
      created_at: '2026-12-08T06:00:00Z',
      document_id: '5',
    });

    const req = {
      session: { userId: '10' },
      body: { type: 'Sakit', reason: 'Demam dan perlu istirahat', attachmentDataUrl: dataUrl },
    } as never;
    const res = createMockResponse();

    await pesertaLeaveCreateController(req, res as never, (() => undefined) as never);
    expect(res.statusCode).toBe(201);
    expect(createSpy).toHaveBeenCalledWith({
      participantUserId: 10,
      type: 'Sakit',
      reason: 'Demam dan perlu istirahat',
      attachmentDataUrl: dataUrl,
    });
  });

  it('validates and forwards peserta leave request updates via pesertaLeaveUpdateController', async () => {
    const invalidIdRes = createMockResponse();
    await pesertaLeaveUpdateController({
      session: { userId: '10' },
      params: { id: 'abc' },
      body: { type: 'Izin', reason: 'Perubahan alasan izin' },
    } as never, invalidIdRes as never, (() => undefined) as never);
    expect(invalidIdRes.statusCode).toBe(400);

    const shortReasonRes = createMockResponse();
    await pesertaLeaveUpdateController({
      session: { userId: '10' },
      params: { id: '12' },
      body: { type: 'Izin', reason: 'abc' },
    } as never, shortReasonRes as never, (() => undefined) as never);
    expect(shortReasonRes.statusCode).toBe(400);

    const updateSpy = vi.spyOn(pesertaLeaveService, 'updateParticipantLeaveRequest').mockResolvedValue({
      id: '12',
      type: 'Sakit',
      start_date: '2026-12-08',
      end_date: '2026-12-08',
      reason: 'Demam tinggi surat dokter menyusul',
      status: 'pending',
      version: 2,
      document_id: null,
    });

    const okRes = createMockResponse();
    await pesertaLeaveUpdateController({
      session: { userId: '10' },
      params: { id: '12' },
      body: { type: 'Sakit', reason: 'Demam tinggi surat dokter menyusul', removeAttachment: true },
    } as never, okRes as never, (() => undefined) as never);
    expect(okRes.statusCode).toBe(200);
    expect(updateSpy).toHaveBeenCalledWith({
      participantUserId: 10,
      leaveId: 12,
      type: 'Sakit',
      reason: 'Demam tinggi surat dokter menyusul',
      removeAttachment: true,
    });
  });

  it('rejects invalid email and forwards email + phone in peserta profile update controller', async () => {
    const invalidEmailRes = createMockResponse();
    await pesertaProfileUpdateController({
      session: { userId: '10' },
      body: { email: 'bukan-email', phone: '081234567890' },
    } as never, invalidEmailRes as never, (() => undefined) as never);
    expect(invalidEmailRes.statusCode).toBe(400);
    expect((invalidEmailRes.payload as { code: string }).code).toBe('INVALID_EMAIL_INPUT');

    const updateSpy = vi.spyOn(pesertaLeaveService, 'updateParticipantProfile').mockResolvedValue({
      no_telp: '+6281234567890',
      email: 'baru@example.com',
    });

    const okRes = createMockResponse();
    await pesertaProfileUpdateController({
      session: { userId: '10' },
      body: { email: 'baru@example.com', phone: '081234567890' },
    } as never, okRes as never, (() => undefined) as never);
    expect(okRes.statusCode).toBe(200);
    expect(updateSpy).toHaveBeenCalledWith({
      participantUserId: 10,
      phone: '081234567890',
      email: 'baru@example.com',
    });
    expect(okRes.payload).toEqual({
      no_telp: '+6281234567890',
      email: 'baru@example.com',
    });
  });

  it('formats late durations consistently as HH:MM:SS', () => {
    expect(formatLateDuration(0)).toBe('00:00:00');
    expect(formatLateDuration(45)).toBe('00:45:00');
    expect(formatLateDuration(45, true)).toBe('00:45:00');
    expect(formatLateDuration(60)).toBe('01:00:00');
    expect(formatLateDuration(75, true)).toBe('01:15:00');
    expect(formatLateDuration(125)).toBe('02:05:00');
    expect(formatLateDurationSeconds(0)).toBe('00:00:00');
    expect(formatLateDurationSeconds(365)).toBe('00:06:05');
    expect(formatLateDurationSeconds(22357)).toBe('06:12:37');
  });
});
