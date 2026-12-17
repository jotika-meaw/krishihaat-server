import { catchAsync } from '../../utils/catchAsync';
import { sendResponse } from '../../utils/sendResponse';
import * as UserService from './user.service';

export const getMe = catchAsync(async (req, res) => {
  const data = await UserService.getMe(req.user!.email);
  sendResponse(res, { message: 'Profile loaded', data });
});
export const updateMe = catchAsync(async (req, res) => {
  const data = await UserService.updateMe(req.user!.email, req.body);
  sendResponse(res, { message: 'Profile updated', data });
});
export const getAllUsers = catchAsync(async (req, res) => {
  const { users, ...meta } = await UserService.getAllUsers(req.query);
  sendResponse(res, { message: 'Users loaded', data: users, meta });
});
export const setOperatorVerified = catchAsync(async (req, res) => {
  const data = await UserService.setOperatorVerified(String(req.params.id), req.body.isVerified);
  sendResponse(res, { message: 'Verification updated', data });
});
export const getAllBatchesForAdmin = catchAsync(async (req, res) => {
  const { batches, ...meta } = await UserService.getAllBatchesForAdmin(req.query);
  sendResponse(res, { message: 'Batches loaded', data: batches, meta });
});
export const getAllPayments = catchAsync(async (req, res) => {
  const { payments, ...meta } = await UserService.getAllPayments(req.query);
  sendResponse(res, { message: 'Payments loaded', data: payments, meta });
});
