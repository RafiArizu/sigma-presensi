import type { RequestHandler } from 'express';
import { DashboardModel } from '../../models/DashboardModel.js';

export const dashboardStatsController: RequestHandler = async (_request, response, next) => {
  try {
    response.json(await DashboardModel.getStats());
  } catch (error) {
    next(error);
  }
};
