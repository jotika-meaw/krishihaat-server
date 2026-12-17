import { z } from 'zod';
import { BATCH_STATUS, BD_DISTRICTS, CROP_CATEGORIES } from '../../utils/constants';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');

const batchFields = z.object({
  cropId: objectId,
  title: z.string().trim().min(5).max(100),
  description: z.string().trim().min(20).max(1500),
  image: z.url(),
  district: z.enum(BD_DISTRICTS),
  harvestDate: z.coerce.date().refine((d) => d.getTime() > Date.now(), 'Harvest date must be in the future'),
  totalKg: z.number().int().positive(),
  pricePerKg: z.number().positive(),
  minOrderKg: z.number().int().positive(),
  deliveryCharge: z.number().min(0),
});

export const createBatchSchema = z.object({
  body: batchFields.refine((b) => b.minOrderKg <= b.totalKg, { path: ['minOrderKg'], message: 'Minimum order cannot exceed total kg' }),
});
export const updateBatchSchema = z.object({ body: batchFields.partial() });
export const updateBatchStatusSchema = z.object({
  body: z.object({ status: z.enum(['dispatched', 'delivered', 'cancelled']) }),
});

export const myBatchesQuerySchema = z.object({
  query: z.object({
    status: z.enum(BATCH_STATUS).optional(),
  }),
});

export const batchQuerySchema = z.object({
  query: z.object({
    search: z.string().trim().max(60).optional(),
    category: z.enum(CROP_CATEGORIES).optional(),
    district: z.enum(BD_DISTRICTS).optional(),
    sort: z.enum(['price-asc', 'price-desc', 'harvest-asc']).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(9),
  }),
});
