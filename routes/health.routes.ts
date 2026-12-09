import { Router } from 'express';
import { currentUserController } from '../controllers/auth/CurrentUser.controller.js';
import { loginController } from '../controllers/auth/Login.controller.js';
import { logoutController } from '../controllers/auth/Logout.controller.js';
import { userController } from '../controllers/admin/User.controller.js';
import { dashboardStatsController } from '../controllers/admin/Dashboard.controller.js';
import { staffDashboardStatsController, staffTodayAttendanceUpdateController } from '../controllers/staff/StaffDashboard.controller.js';
import { staffAttendanceCalendarController } from '../controllers/staff/StaffAttendanceCalendar.controller.js';
import { staffLeaveListController, staffLeaveUpdateController } from '../controllers/staff/StaffLeave.controller.js';
import { staffParticipantCreateController, staffParticipantDeleteController, staffParticipantDetailController, staffParticipantPatchController, staffParticipantUpdateController, staffParticipantsController } from '../controllers/staff/StaffParticipants.controller.js';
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
import { adminInstitutPendidikanController } from '../controllers/admin/InstitutPendidikan.controller.js';
import { staffInstitutPendidikanController } from '../controllers/staff/StaffInstitutPendidikan.controller.js';
import { pesertaMissedCheckoutStatusController, pesertaMissedCheckoutSubmitController } from '../controllers/peserta/MissedCheckout.controller.js';
import {
  pesertaDashboardController,
  pesertaLeaveCancelController,
  pesertaLeaveCreateController,
  pesertaLeaveListController,
  pesertaLeaveUpdateController,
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
const superAdminOnly = [requireAuthentication, requireRole('super_admin')];
const staffOnly = [requireAuthentication, requireRole('staff_presensi')];
const pesertaOnly = [requireAuthentication, requireRole('peserta')];

healthRouter.get('/health', healthController);
healthRouter.post('/auth/login', loginController.login);
healthRouter.get('/auth/currentUser', requireAuthentication, currentUserController.currentUser);
healthRouter.post('/auth/logout', requireAuthentication, logoutController.logout);
healthRouter.get('/admin/dashboard/stats', ...superAdminOnly, dashboardStatsController);
healthRouter.get('/staff/dashboard/stats', ...staffOnly, staffDashboardStatsController);
healthRouter.put('/staff/attendance-today/:participantUserId', ...staffOnly, staffTodayAttendanceUpdateController);
healthRouter.get('/staff/attendance-calendar', ...staffOnly, staffAttendanceCalendarController);
healthRouter.get('/staff/leave-requests', ...staffOnly, staffLeaveListController);
healthRouter.put('/staff/leave-requests/:id', ...staffOnly, staffLeaveUpdateController);
healthRouter.get('/staff/participants', ...staffOnly, staffParticipantsController);
healthRouter.get('/staff/participants/:id', ...staffOnly, staffParticipantDetailController);
healthRouter.post('/staff/participants', ...staffOnly, staffParticipantCreateController);
healthRouter.put('/staff/participants/:id', ...staffOnly, staffParticipantUpdateController);
healthRouter.patch('/staff/participants/:id', ...staffOnly, staffParticipantPatchController);
healthRouter.delete('/staff/participants/:id', ...staffOnly, staffParticipantDeleteController);
healthRouter.get('/staff/schedules', ...staffOnly, staffSchedulesController);
healthRouter.post('/staff/schedules', ...staffOnly, staffScheduleCreateController);
healthRouter.put('/staff/schedules/:id', ...staffOnly, staffScheduleUpdateController);
healthRouter.delete('/staff/schedules/:id', ...staffOnly, staffScheduleDeleteController);
healthRouter.get('/staff/locations', ...staffOnly, staffLocationsListController);
healthRouter.get('/staff/locations/:id', ...staffOnly, staffLocationDetailController);
healthRouter.post('/staff/locations', ...staffOnly, staffLocationCreateController);
healthRouter.put('/staff/locations/:id', ...staffOnly, staffLocationUpdateController);
healthRouter.delete('/staff/locations/:id', ...staffOnly, staffLocationRemoveController);
healthRouter.get('/staff/institutions', ...staffOnly, staffInstitutPendidikanController.list);
healthRouter.post('/staff/institutions', ...staffOnly, staffInstitutPendidikanController.create);
healthRouter.put('/staff/institutions/:id', ...staffOnly, staffInstitutPendidikanController.update);
healthRouter.delete('/staff/institutions/:id', ...staffOnly, staffInstitutPendidikanController.remove);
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
healthRouter.get('/admin/users', ...superAdminOnly, userController.list);
healthRouter.get('/admin/users/:id', ...superAdminOnly, userController.detail);
healthRouter.post('/admin/users', ...superAdminOnly, userController.create);
healthRouter.put('/admin/users/:id', ...superAdminOnly, userController.update);
healthRouter.post('/admin/users/:id/restore', ...superAdminOnly, userController.restore);
healthRouter.delete('/admin/users/:id/permanent', ...superAdminOnly, userController.permanentRemove);
healthRouter.delete('/admin/users/:id', ...superAdminOnly, userController.remove);
healthRouter.get('/admin/institutions', ...superAdminOnly, adminInstitutPendidikanController.list);
healthRouter.get('/admin/institutions/:id', ...superAdminOnly, adminInstitutPendidikanController.detail);
healthRouter.post('/admin/institutions', ...superAdminOnly, adminInstitutPendidikanController.create);
healthRouter.put('/admin/institutions/:id', ...superAdminOnly, adminInstitutPendidikanController.update);
healthRouter.post('/admin/institutions/:id/restore', ...superAdminOnly, adminInstitutPendidikanController.restore);
healthRouter.delete('/admin/institutions/:id/permanent', ...superAdminOnly, adminInstitutPendidikanController.permanentRemove);
healthRouter.delete('/admin/institutions/:id', ...superAdminOnly, adminInstitutPendidikanController.remove);

healthRouter.get('/pages/login', (_request, response) => {
  response.json({ path: '/auth/login', page: 'Login' });
});

healthRouter.get('/super-admin/dashboard', ...superAdminOnly, (_request, response) => {
  response.json({ page: 'super-admin-dashboard', role: 'super_admin' });
});

healthRouter.get('/admin/dashboard', ...superAdminOnly, (_request, response) => {
  response.json({ page: 'super-admin-dashboard', role: 'super_admin' });
});







