import { catchAsync } from '../../utils/catchAsync';
import { sendResponse } from '../../utils/sendResponse';
import type { BatchStatus } from '../../utils/constants';
import type { BatchQuery } from './batch.interface';
import * as BatchService from './batch.service';

export const getBatches = catchAsync(async (req, res) => {
  const { batches, ...meta } = await BatchService.getBatches(req.query as unknown as BatchQuery);
  sendResponse(res, { message: 'Batches loaded', data: batches, meta });
});
export const getLatestBatches = catchAsync(async (_req, res) => {
  const data = await BatchService.getLatestBatches();
  sendResponse(res, { message: 'Latest batches loaded', data });
});
export const getBatchById = catchAsync(async (req, res) => {
  const data = await BatchService.getBatchById(String(req.params.id));
  sendResponse(res, { message: 'Batch loaded', data });
});
export const createBatch = catchAsync(async (req, res) => {
  const data = await BatchService.createBatch(req.user!.email, req.body);
  sendResponse(res, { statusCode: 201, message: 'Batch published', data });
});
export const updateBatch = catchAsync(async (req, res) => {
  const data = await BatchService.updateBatch(req.user!.email, String(req.params.id), req.body);
  sendResponse(res, { message: 'Batch updated', data });
});
export const deleteBatch = catchAsync(async (req, res) => {
  await BatchService.deleteBatch(req.user!.email, String(req.params.id));
  sendResponse(res, { message: 'Batch deleted' });
});
export const updateBatchStatus = catchAsync(async (req, res) => {
  const data = await BatchService.updateBatchStatus(req.user!.email, String(req.params.id), req.body.status);
  sendResponse(res, { message: 'Batch status updated', data });
});
export const getBatchOrders = catchAsync(async (req, res) => {
  const data = await BatchService.getBatchOrders(req.user!.email, String(req.params.id));
  sendResponse(res, { message: 'Batch orders loaded', data });
});
export const getMyBatches = catchAsync(async (req, res) => {
  const data = await BatchService.getMyBatches(req.user!.email, req.query as unknown as { status?: BatchStatus });
  sendResponse(res, { message: 'Your batches loaded', data });
});
