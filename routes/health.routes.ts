import { Router } from 'express';
import { currentUserController } from '../controllers/auth/CurrentUser.controller.js';
import { loginController } from '../controllers/auth/Login.controller.js';
import { logoutController } from '../controllers/auth/Logout.controller.js';
import {
  quickAttendanceChallengeController,
  quickAttendanceSubmitController,
} from '../controllers/auth/QuickAttendance.controller.js';
import {
  confirmResetPasswordController,
  forgotPasswordController,
  verifyResetOtpController,
} from '../controllers/auth/ResetPassword.Controller.js';
import { staffDashboardStatsController, showAttendancePhotoController, staffTodayAttendanceUpdateController } from '../controllers/staff/StaffDashboard.controller.js';
import {
  staffEvaluationCreateController,
  staffEvaluationDeleteController,
  staffEvaluationsListController,
  staffEvaluationSuggestController,
  staffEvaluationUpdateController,
} from '../controllers/staff/StaffEvaluation.controller.js';
import { staffAttendanceCalendarController } from '../controllers/staff/StaffAttendanceCalendar.controller.js';
import { staffLeaveDocumentController, staffLeaveListController, staffLeaveUpdateController } from '../controllers/staff/StaffLeave.controller.js';
import { staffNotificationsController } from '../controllers/staff/StaffNotifications.controller.js';
import { staffParticipantsController, staffParticipantCreateController, staffParticipantDeleteController, staffParticipantDetailController, staffParticipantPatchController, staffParticipantUpdateController } from '../controllers/staff/StaffParticipants.controller.js';
import {
  staffPasswordChangeController,
  staffProfileGetController,
  staffProfileUpdateController,
} from '../controllers/staff/StaffProfile.controller.js';
import {
  staffLocationCreateController,
  staffLocationDetailController,
  staffLocationRemoveController,
  staffLocationsListController,
  staffLocationUpdateController,
  staffScheduleCreateController,
  staffScheduleDeleteController,
  staffScheduleUpdateController,
  staffSchedulesController,
} from '../controllers/staff/StaffSchedule.controller.js';
import { staffInstitutPendidikanController } from '../controllers/staff/StaffInstitutPendidikan.controller.js';
import { pesertaMissedCheckoutStatusController, pesertaMissedCheckoutSubmitController } from '../controllers/peserta/MissedCheckout.controller.js';
import {
  pesertaDashboardController,
  pesertaLeaveCancelController,
  pesertaLeaveCreateController,
  pesertaLeaveListController,
  pesertaLeaveUpdateController,
  pesertaNotificationsController,
  pesertaOwnedLeaveDocumentController,
  pesertaPasswordChangeController,
  pesertaProfileGetController,
  pesertaProfileUpdateController,
  pesertaScheduleController,
} from '../controllers/peserta/PesertaPortal.controller.js';
import {
  pesertaCheckInController,
  pesertaCheckOutController,
  pesertaOwnedPhotoController,
  pesertaPresensiOverviewController,
} from '../controllers/peserta/PesertaAttendance.controller.js';

import { healthController } from '../controllers/Health.controller.js';
import { requireAuthentication, requireRole } from '../middlewares/auth.middleware.js';

export const healthRouter = Router();
const staffOnly = [requireAuthentication, requireRole('staff_presensi')];
const pesertaOnly = [requireAuthentication, requireRole('peserta')];

healthRouter.get('/health', healthController);

// Auth Method
healthRouter.post('/auth/login', loginController.login);
healthRouter.post('/auth/forgot-password', forgotPasswordController);
healthRouter.post('/auth/reset-password/verify-otp', verifyResetOtpController);
healthRouter.post('/auth/reset-password/confirm', confirmResetPasswordController);
healthRouter.post('/auth/quick-attendance/challenge', quickAttendanceChallengeController);
healthRouter.post('/auth/quick-attendance/submit', quickAttendanceSubmitController);
healthRouter.get('/auth/currentUser', requireAuthentication, currentUserController.currentUser);
healthRouter.post('/auth/logout', requireAuthentication, logoutController.logout);

// Staff Presensi : Dashboard Method
healthRouter.get('/staff/dashboard/stats', ...staffOnly, staffDashboardStatsController);
healthRouter.get('/staff/attendance-photos/:photoId', ...staffOnly, showAttendancePhotoController);
healthRouter.put('/staff/attendance-today/:participantUserId', ...staffOnly, staffTodayAttendanceUpdateController);
healthRouter.get('/staff/attendance-calendar', ...staffOnly, staffAttendanceCalendarController);

// Staff Presensi : Pengajuan Izin Method
healthRouter.get('/staff/leave-requests', ...staffOnly, staffLeaveListController);
healthRouter.get('/staff/leave-requests/:id/document', ...staffOnly, staffLeaveDocumentController);
healthRouter.put('/staff/leave-requests/:id', ...staffOnly, staffLeaveUpdateController);

// Staff Presensi : Kelola Peserta Prakerin Method
healthRouter.get('/staff/participants', ...staffOnly, staffParticipantsController);
healthRouter.get('/staff/participants/:id', ...staffOnly, staffParticipantDetailController);
healthRouter.post('/staff/participants', ...staffOnly, staffParticipantCreateController);
healthRouter.put('/staff/participants/:id', ...staffOnly, staffParticipantUpdateController);
healthRouter.patch('/staff/participants/:id', ...staffOnly, staffParticipantPatchController);
healthRouter.delete('/staff/participants/:id', ...staffOnly, staffParticipantDeleteController);

// Staff Presensi : Jadwal Method
healthRouter.get('/staff/schedules', ...staffOnly, staffSchedulesController);
healthRouter.post('/staff/schedules', ...staffOnly, staffScheduleCreateController);
healthRouter.put('/staff/schedules/:id', ...staffOnly, staffScheduleUpdateController);
healthRouter.delete('/staff/schedules/:id', ...staffOnly, staffScheduleDeleteController);

// Staff Presensi : Lokasi Method
healthRouter.get('/staff/locations', ...staffOnly, staffLocationsListController);
healthRouter.get('/staff/locations/:id', ...staffOnly, staffLocationDetailController);
healthRouter.post('/staff/locations', ...staffOnly, staffLocationCreateController);
healthRouter.put('/staff/locations/:id', ...staffOnly, staffLocationUpdateController);
healthRouter.delete('/staff/locations/:id', ...staffOnly, staffLocationRemoveController);

// Staff Presensi : Insitut Pendidikan Method
healthRouter.get('/staff/institutions', ...staffOnly, staffInstitutPendidikanController.list);
healthRouter.post('/staff/institutions', ...staffOnly, staffInstitutPendidikanController.create);
healthRouter.put('/staff/institutions/:id', ...staffOnly, staffInstitutPendidikanController.update);
healthRouter.delete('/staff/institutions/:id', ...staffOnly, staffInstitutPendidikanController.remove);

// Staff Presensi : Evaluasi Peserta Method
healthRouter.get('/staff/evaluations', ...staffOnly, staffEvaluationsListController);
healthRouter.get('/staff/evaluations/suggest', ...staffOnly, staffEvaluationSuggestController);
healthRouter.post('/staff/evaluations', ...staffOnly, staffEvaluationCreateController);
healthRouter.put('/staff/evaluations/:id', ...staffOnly, staffEvaluationUpdateController);
healthRouter.delete('/staff/evaluations/:id', ...staffOnly, staffEvaluationDeleteController);

// Staff Presensi : Profile Method
healthRouter.get('/staff/profile', ...staffOnly, staffProfileGetController);
healthRouter.patch('/staff/profile', ...staffOnly, staffProfileUpdateController);
healthRouter.post('/staff/profile/password', ...staffOnly, staffPasswordChangeController);

// Staff Presensi : Notifikasi
healthRouter.get('/staff/notifications', ...staffOnly, staffNotificationsController);

// Peserta 
healthRouter.get('/peserta/missed-checkout', ...pesertaOnly, pesertaMissedCheckoutStatusController);
healthRouter.post('/peserta/missed-checkout', ...pesertaOnly, pesertaMissedCheckoutSubmitController);
healthRouter.get('/peserta/dashboard', ...pesertaOnly, pesertaDashboardController);
healthRouter.get('/peserta/presensi', ...pesertaOnly, pesertaPresensiOverviewController);
healthRouter.post('/peserta/presensi/check-in', ...pesertaOnly, pesertaCheckInController);
healthRouter.post('/peserta/presensi/check-out', ...pesertaOnly, pesertaCheckOutController);
healthRouter.get('/peserta/presensi/photos/:photoId', ...pesertaOnly, pesertaOwnedPhotoController);
healthRouter.get('/peserta/leave-requests', ...pesertaOnly, pesertaLeaveListController);
healthRouter.post('/peserta/leave-requests', ...pesertaOnly, pesertaLeaveCreateController);
healthRouter.get('/peserta/leave-requests/:id/document', ...pesertaOnly, pesertaOwnedLeaveDocumentController);
healthRouter.put('/peserta/leave-requests/:id', ...pesertaOnly, pesertaLeaveUpdateController);
healthRouter.post('/peserta/leave-requests/:id/cancel', ...pesertaOnly, pesertaLeaveCancelController);
healthRouter.get('/peserta/profile', ...pesertaOnly, pesertaProfileGetController);
healthRouter.get('/peserta/schedules', ...pesertaOnly, pesertaScheduleController);
healthRouter.patch('/peserta/profile', ...pesertaOnly, pesertaProfileUpdateController);
healthRouter.post('/peserta/profile/password', ...pesertaOnly, pesertaPasswordChangeController);
healthRouter.get('/peserta/notifications', ...pesertaOnly, pesertaNotificationsController);

healthRouter.get('/pages/login', (_request, response) => {
  response.json({ path: '/auth/login', page: 'Login' });
});







