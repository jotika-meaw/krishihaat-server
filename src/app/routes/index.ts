import { Router } from 'express';
import { aiRoutes } from '../modules/ai/ai.route';
import { batchRoutes } from '../modules/batch/batch.route';
import { cropRoutes } from '../modules/crop/crop.route';
import { orderRoutes } from '../modules/order/order.route';
import { paymentRoutes } from '../modules/payment/payment.route';
import { adminStatsRoutes, buyerStatsRoutes, operatorStatsRoutes } from '../modules/stats/stats.route';
import { adminUserRoutes, userRoutes } from '../modules/user/user.route';

const router = Router();

router.use('/users', userRoutes);
router.use('/crops', cropRoutes);
router.use('/batches', batchRoutes);
router.use('/orders', orderRoutes);
router.use('/payments', paymentRoutes);
router.use('/ai', aiRoutes);
router.use('/admin', adminUserRoutes);
router.use('/admin', adminStatsRoutes);
router.use('/operator', operatorStatsRoutes);
router.use('/buyer', buyerStatsRoutes);

export default router;
