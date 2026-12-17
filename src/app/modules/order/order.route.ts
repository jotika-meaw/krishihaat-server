import { Router } from 'express';
import { verifyToken, verifyUser } from '../../middlewares/auth';
import { validateRequest } from '../../middlewares/validateRequest';
import * as OrderController from './order.controller';
import { createOrderSchema, getMyOrdersQuerySchema } from './order.validation';

/** Mounted at /api/orders */
export const orderRoutes = Router()
  .post('/', verifyToken, verifyUser, validateRequest(createOrderSchema), OrderController.createOrder)
  .get('/my', verifyToken, verifyUser, validateRequest(getMyOrdersQuerySchema), OrderController.getMyOrders)
  .get('/by-tran/:tranId', verifyToken, verifyUser, OrderController.getOrderByTranId)
  .get('/:id', verifyToken, OrderController.getOrderById);
