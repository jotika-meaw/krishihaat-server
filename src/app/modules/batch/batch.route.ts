import { Router } from 'express';
import { verifyOperator, verifyToken, verifyVerifiedOperator } from '../../middlewares/auth';
import { validateRequest } from '../../middlewares/validateRequest';
import * as BatchController from './batch.controller';
import { batchQuerySchema, createBatchSchema, myBatchesQuerySchema, updateBatchSchema, updateBatchStatusSchema } from './batch.validation';

/** Mounted at /api/batches. Fixed paths come before /:id. */
export const batchRoutes = Router()
  .get('/', validateRequest(batchQuerySchema), BatchController.getBatches)
  .get('/latest', BatchController.getLatestBatches)
  .get('/mine/list', verifyToken, verifyOperator, validateRequest(myBatchesQuerySchema), BatchController.getMyBatches)
  .get('/:id', BatchController.getBatchById)
  .post('/', verifyToken, verifyVerifiedOperator, validateRequest(createBatchSchema), BatchController.createBatch)
  .patch('/:id', verifyToken, verifyVerifiedOperator, validateRequest(updateBatchSchema), BatchController.updateBatch)
  .delete('/:id', verifyToken, verifyVerifiedOperator, BatchController.deleteBatch)
  .patch('/:id/status', verifyToken, verifyVerifiedOperator, validateRequest(updateBatchStatusSchema), BatchController.updateBatchStatus)
  .get('/:id/orders', verifyToken, verifyOperator, BatchController.getBatchOrders);
