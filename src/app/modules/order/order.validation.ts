import { z } from 'zod';
import { BD_DISTRICTS, ORDER_STATUS } from '../../utils/constants';

export const createOrderSchema = z.object({
  body: z.object({
    batchId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid batch id'),
    buyerPhone: z.string().trim().regex(/^(?:\+?88)?01[3-9]\d{8}$/, 'Enter a valid Bangladeshi mobile number'),
    deliveryAddress: z.string().trim().min(8).max(200),
    deliveryDistrict: z.enum(BD_DISTRICTS),
    quantityKg: z.number().int('Whole kilos only').positive(),
  }),
});

export const getMyOrdersQuerySchema = z.object({
  query: z.object({
    status: z.enum(ORDER_STATUS).optional(),
  }),
});
