import type { RequestHandler } from 'express';
import { StaffDashboardModel } from '../../models/StaffDashboardModel.js';

export const staffDashboardStatsController: RequestHandler = async (request, response, next) => {
  try {
    response.json(await StaffDashboardModel.getStats(String(request.session.userId)));
  } catch (error) {
    next(error);
  }
};
