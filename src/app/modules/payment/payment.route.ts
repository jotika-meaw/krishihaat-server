import { Router } from 'express';
import { verifyToken, verifyUser } from '../../middlewares/auth';
import { validateRequest } from '../../middlewares/validateRequest';
import * as PaymentController from './payment.controller';
import { sslCallbackSchema } from './payment.validation';

/** Mounted at /api/payments */
export const paymentRoutes = Router()
  .post('/success/:tranId', validateRequest(sslCallbackSchema), PaymentController.success)
  .post('/fail/:tranId', validateRequest(sslCallbackSchema), PaymentController.fail)
  .post('/cancel/:tranId', validateRequest(sslCallbackSchema), PaymentController.cancel)
  .post('/ipn', PaymentController.ipn)
  .get('/my', verifyToken, verifyUser, PaymentController.getMyPayments);
