import { Router } from 'express';
import { verifyToken, verifyUser, verifyVerifiedOperator } from '../../middlewares/auth';
import { validateRequest } from '../../middlewares/validateRequest';
import * as AiController from './ai.controller';
import { assistantSchema, batchDescriptionSchema } from './ai.validation';

/** Mounted at /api/ai */
export const aiRoutes = Router()
  .post('/assistant', verifyToken, verifyUser, validateRequest(assistantSchema), AiController.assistant)
  .post('/batch-description', verifyToken, verifyVerifiedOperator, validateRequest(batchDescriptionSchema), AiController.batchDescription);
