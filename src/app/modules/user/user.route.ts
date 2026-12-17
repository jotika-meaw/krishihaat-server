import { Router } from 'express';
import { verifyAdmin, verifyToken } from '../../middlewares/auth';
import { validateRequest } from '../../middlewares/validateRequest';
import * as UserController from './user.controller';
import {
  adminBatchesQuerySchema,
  adminPaymentsQuerySchema,
  adminUsersQuerySchema,
  updateProfileSchema,
  verifyOperatorSchema,
} from './user.validation';

/** Mounted at /api/users */
export const userRoutes = Router()
  .get('/me', verifyToken, UserController.getMe)
  .patch('/me', verifyToken, validateRequest(updateProfileSchema), UserController.updateMe);

/** Mounted at /api/admin */
export const adminUserRoutes = Router()
  .get('/users', verifyToken, verifyAdmin, validateRequest(adminUsersQuerySchema), UserController.getAllUsers)
  .patch('/users/:id/verify', verifyToken, verifyAdmin, validateRequest(verifyOperatorSchema), UserController.setOperatorVerified)
  .get('/batches', verifyToken, verifyAdmin, validateRequest(adminBatchesQuerySchema), UserController.getAllBatchesForAdmin)
  .get('/payments', verifyToken, verifyAdmin, validateRequest(adminPaymentsQuerySchema), UserController.getAllPayments);
