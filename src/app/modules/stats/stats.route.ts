import { Router } from 'express';
import { verifyAdmin, verifyOperator, verifyToken, verifyUser } from '../../middlewares/auth';
import * as StatsController from './stats.controller';

/** Mounted at /api/admin */
export const adminStatsRoutes = Router().get('/stats', verifyToken, verifyAdmin, StatsController.adminStats);
/** Mounted at /api/operator */
export const operatorStatsRoutes = Router().get('/stats', verifyToken, verifyOperator, StatsController.operatorStats);
/** Mounted at /api/buyer */
export const buyerStatsRoutes = Router().get('/stats', verifyToken, verifyUser, StatsController.buyerStats);
