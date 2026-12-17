import { catchAsync } from '../../utils/catchAsync';
import { sendResponse } from '../../utils/sendResponse';
import * as StatsService from './stats.service';

export const adminStats = catchAsync(async (_req, res) => {
  sendResponse(res, { message: 'Platform stats loaded', data: await StatsService.getAdminStats() });
});
export const operatorStats = catchAsync(async (req, res) => {
  sendResponse(res, { message: 'Your stats loaded', data: await StatsService.getOperatorStats(req.user!.email) });
});
export const buyerStats = catchAsync(async (req, res) => {
  sendResponse(res, { message: 'Your stats loaded', data: await StatsService.getBuyerStats(req.user!.email) });
});
