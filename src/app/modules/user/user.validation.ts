import { z } from 'zod';
import { BATCH_STATUS, BD_DISTRICTS, ROLES, TRANSACTION_STATUS } from '../../utils/constants';

// Spaces and dashes are dropped (01712-345678 is saved as 01712345678); an empty value clears the number.
const profilePhone = z
  .string()
  .transform((v) => v.replace(/[\s-]/g, ''))
  .pipe(z.string().regex(/^$|^(?:\+?88)?01[3-9]\d{8}$/, 'Enter a valid Bangladeshi mobile number'));

export const updateProfileSchema = z.object({
  body: z.object({
    name: z.string().trim().min(2).max(80).optional(),
    image: z.url().optional(),
    phone: profilePhone.optional(),
    district: z.enum(BD_DISTRICTS).optional(),
    address: z.string().trim().max(200).optional(),
    farmName: z.string().trim().min(2).max(80).optional(),
  }),
});

export const verifyOperatorSchema = z.object({
  params: z.object({ id: z.string().length(24) }),
  body: z.object({ isVerified: z.boolean() }),
});

const pagination = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};

export const adminUsersQuerySchema = z.object({
  query: z.object({
    role: z.enum(ROLES).optional(),
    search: z.string().trim().max(80).optional(),
    ...pagination,
  }),
});

export const adminBatchesQuerySchema = z.object({
  query: z.object({
    status: z.enum(BATCH_STATUS).optional(),
    ...pagination,
  }),
});

export const adminPaymentsQuerySchema = z.object({
  query: z.object({
    status: z.enum(TRANSACTION_STATUS).optional(),
    ...pagination,
  }),
});
