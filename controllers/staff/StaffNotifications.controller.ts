import type { RequestHandler } from 'express';
import { listStaffNotifications } from '../../services/Notifications.service.js';

export const staffNotificationsController: RequestHandler = async (request, response, next) => {
  try {
    const payload = await listStaffNotifications(Number(request.session.userId));
    response.json(payload);
  } catch (error) {
    next(error);
  }
};
