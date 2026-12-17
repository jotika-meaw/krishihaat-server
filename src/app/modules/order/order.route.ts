import { Router } from 'express';
import { verifyToken, verifyUser } from '../../middlewares/auth';
import { validateRequest } from '../../middlewares/validateRequest';
import * as OrderController from './order.controller';
import { createOrderSchema } from './order.validation';

/** Mounted at /api/orders */
export const orderRoutes = Router()
  .post('/', verifyToken, verifyUser, validateRequest(createOrderSchema), OrderController.createOrder)
  .get('/my', verifyToken, verifyUser, OrderController.getMyOrders)
  .get('/:id', verifyToken, OrderController.getOrderById);
