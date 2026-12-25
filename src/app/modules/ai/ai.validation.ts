import { z } from 'zod';
import { BD_DISTRICTS } from '../../utils/constants';

export const assistantSchema = z.object({
  body: z.object({
    message: z.string().trim().min(2).max(500),
    history: z
      .array(z.object({ role: z.enum(['user', 'model']), text: z.string().max(2000) }))
      .max(12)
      .optional(),
  }),
});

export const batchDescriptionSchema = z.object({
  body: z.object({
    cropId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid crop id'),
    district: z.enum(BD_DISTRICTS),
    keywords: z.string().trim().max(200).default(''),
  }),
});
