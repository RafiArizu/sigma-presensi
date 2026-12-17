import type { RequestHandler } from 'express';
import { listStaffNotifications } from '../../services/Notifications.service.js';

export const staffNotificationsController: RequestHandler = async (req, res, next) => {
  try {
    const payload = await listStaffNotifications(Number(req.session.userId));
    res.json(payload);
  } catch (error) {
    next(error);
  }
};
