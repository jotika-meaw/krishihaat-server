import { z } from 'zod';
import { BD_DISTRICTS } from '../../utils/constants';

export const updateProfileSchema = z.object({
  body: z.object({
    name: z.string().trim().min(2).max(80).optional(),
    image: z.url().optional(),
    phone: z.string().trim().regex(/^(?:\+?88)?01[3-9]\d{8}$/, 'Enter a valid Bangladeshi mobile number').optional(),
    district: z.enum(BD_DISTRICTS).optional(),
    address: z.string().trim().max(200).optional(),
    farmName: z.string().trim().min(2).max(80).optional(),
  }),
});

export const verifyOperatorSchema = z.object({
  params: z.object({ id: z.string().length(24) }),
  body: z.object({ isVerified: z.boolean() }),
});
