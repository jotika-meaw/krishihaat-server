import { Router } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { verifyToken, verifyUser, verifyVerifiedOperator } from '../../middlewares/auth';
import { validateRequest } from '../../middlewares/validateRequest';
import * as AiController from './ai.controller';
import { assistantSchema, batchDescriptionSchema } from './ai.validation';

const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.email ?? ipKeyGenerator(req.ip ?? ''),
  message: { success: false, message: 'Too many AI requests. Please wait a minute and try again.' },
});

/** Mounted at /api/ai */
export const aiRoutes = Router()
  .post('/assistant', verifyToken, aiLimiter, verifyUser, validateRequest(assistantSchema), AiController.assistant)
  .post('/batch-description', verifyToken, aiLimiter, verifyVerifiedOperator, validateRequest(batchDescriptionSchema), AiController.batchDescription);
