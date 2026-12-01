import { describe, expect, it } from 'vitest';
import { parseValidatedPhotoDataUrl } from '../adapters/privatePhotoStorage.js';
import {
  pesertaLeaveCreateController,
  pesertaPasswordChangeController,
  pesertaProfileUpdateController,
} from '../controllers/peserta/PesertaPortal.controller.js';
import { pesertaCheckInController } from '../controllers/peserta/PesertaAttendance.controller.js';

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
});
