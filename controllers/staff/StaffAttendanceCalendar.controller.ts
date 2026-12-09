import type { RequestHandler } from 'express';
import { z } from 'zod';
import { jakartaTodayDate, StaffAttendanceCalendarModel } from '../../models/StaffAttendanceCalendarModel.js';
import { attachLateDurationLabels } from '../peserta/PesertaAttendance.controller.js';

const calendarQuerySchema = z.object({
  participant_user_id: z.string().regex(/^\d+$/, 'ID peserta tidak valid').optional(),
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Format bulan harus YYYY-MM').optional(),
});

export const staffAttendanceCalendarController: RequestHandler = async (request, response, next) => {
  try {
    const parsed = calendarQuerySchema.safeParse({
      participant_user_id: typeof request.query.participant_user_id === 'string' && request.query.participant_user_id.trim()
        ? request.query.participant_user_id.trim()
        : undefined,
      month: typeof request.query.month === 'string' && request.query.month.trim()
        ? request.query.month.trim()
        : undefined,
    });

    if (!parsed.success) {
      response.status(400).json({
        code: 'INVALID_CALENDAR_QUERY',
        message: 'Parameter peserta atau bulan rekap tidak valid',
      });
      return;
    }

    const month = parsed.data.month ?? jakartaTodayDate().slice(0, 7);
    const participantUserId = parsed.data.participant_user_id
      ? Number(parsed.data.participant_user_id)
      : null;

    const data = await StaffAttendanceCalendarModel.getParticipantMonthRecap(participantUserId, month);
    if (!data) {
      response.status(404).json({
        code: 'PARTICIPANT_NOT_FOUND',
        message: 'Peserta tidak ditemukan',
      });
      return;
    }

    response.json({
      ...data,
      days: data.days.map(attachLateDurationLabels),
    });
  } catch (error) {
    next(error);
  }
};
