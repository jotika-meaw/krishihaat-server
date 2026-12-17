import { z } from 'zod';
import { CROP_CATEGORIES } from '../../utils/constants';

const cropBody = z.object({
  name: z.string().trim().min(2).max(60),
  category: z.enum(CROP_CATEGORIES),
  image: z.url(),
  season: z.string().trim().min(3).max(40),
  description: z.string().trim().min(10).max(400),
  isActive: z.boolean().optional(),
});

export const createCropSchema = z.object({ body: cropBody });
export const updateCropSchema = z.object({ body: cropBody.partial() });
