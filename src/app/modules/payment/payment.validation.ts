import { z } from 'zod';

/** SSLCommerz posts these to success/fail/cancel; the rest is ignored. */
export const sslCallbackSchema = z.object({
  params: z.object({ tranId: z.string().min(6) }),
  body: z.looseObject({ val_id: z.string().optional(), tran_id: z.string().optional() }),
});

/** Stripe Checkout's success and cancel redirects carry only our tranId. */
export const stripeReturnSchema = z.object({
  params: z.object({ tranId: z.string().min(6) }),
});
