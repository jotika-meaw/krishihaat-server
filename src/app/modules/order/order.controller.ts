import { catchAsync } from '../../utils/catchAsync';
import { sendResponse } from '../../utils/sendResponse';
import type { MyOrdersQuery } from './order.interface';
import * as OrderService from './order.service';

export const createOrder = catchAsync(async (req, res) => {
  const data = await OrderService.createOrder(req.user!.email, req.body);
  sendResponse(res, { statusCode: 201, message: 'Order created', data });
});
export const getMyOrders = catchAsync(async (req, res) => {
  const data = await OrderService.getMyOrders(req.user!.email, req.query as unknown as MyOrdersQuery);
  sendResponse(res, { message: 'Orders loaded', data });
});
export const getOrderById = catchAsync(async (req, res) => {
  const data = await OrderService.getOrderById(req.user!.email, String(req.params.id));
  sendResponse(res, { message: 'Order loaded', data });
});
export const getOrderByTranId = catchAsync(async (req, res) => {
  const data = await OrderService.getOrderByTranId(req.user!.email, String(req.params.tranId));
  sendResponse(res, { message: 'Order loaded', data });
});
