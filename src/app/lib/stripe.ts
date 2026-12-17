import Stripe from 'stripe';
import { config } from '../config';
import { AppError } from '../utils/AppError';

export interface CreateCheckoutParams {
  totalAmount: number;
  tranId: string;
  orderId: string;
  productName: string;
  description: string;
  customerEmail: string;
}

/** What the payment service needs from a Checkout Session to decide whether an order is paid. */
export interface StripeCheckoutResult {
  id: string;
  tranId: string | null;
  status: string | null;
  paymentStatus: string;
  amount: number | null;
  currency: string | null;
  paymentIntentId?: string;
  cardType?: string;
}

let client: Stripe | undefined;

const getStripe = (): Stripe => {
  if (!config.stripe.secretKey) throw new AppError(503, 'Payment gateway is not configured');
  if (!client) {
    const options: ConstructorParameters<typeof Stripe>[1] = { maxNetworkRetries: 1, timeout: 20_000 };
    // Tests point the SDK at a fake Stripe on localhost.
    if (config.stripe.apiBase) {
      const url = new URL(config.stripe.apiBase);
      options.protocol = url.protocol === 'http:' ? 'http' : 'https';
      options.host = url.hostname;
      options.port = url.port;
    }
    client = new Stripe(config.stripe.secretKey, options);
  }
  return client;
};

/** BDT is a two-decimal currency on Stripe: amounts are sent in poisha. */
const toMinor = (bdt: number) => Math.round(bdt * 100);

export async function createCheckoutSession(p: CreateCheckoutParams): Promise<{ id: string; url: string }> {
  const stripe = getStripe();
  let session: Stripe.Checkout.Session;
  try {
    session = await stripe.checkout.sessions.create({
      mode: 'payment',
      allowed_payment_method_types: ['card'],
      customer_email: p.customerEmail,
      client_reference_id: p.tranId,
      metadata: { tranId: p.tranId, orderId: p.orderId },
      payment_intent_data: { metadata: { tranId: p.tranId, orderId: p.orderId } },
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: 'bdt',
            unit_amount: toMinor(p.totalAmount),
            product_data: { name: p.productName, description: p.description },
          },
        },
      ],
      // Unpaid sessions expire after 30 minutes (Stripe's minimum); the webhook then marks the order failed.
      expires_at: Math.floor(Date.now() / 1000) + 30 * 60,
      success_url: `${config.serverUrl}/api/payments/stripe/success/${p.tranId}`,
      cancel_url: `${config.serverUrl}/api/payments/stripe/cancel/${p.tranId}`,
    });
  } catch {
    throw new AppError(502, 'Payment gateway rejected the payment');
  }
  if (!session.url) throw new AppError(502, 'Payment gateway rejected the payment');
  return { id: session.id, url: session.url };
}

export async function retrieveCheckoutSession(sessionId: string): Promise<StripeCheckoutResult> {
  const stripe = getStripe();
  let session: Stripe.Checkout.Session;
  try {
    session = await stripe.checkout.sessions.retrieve(sessionId, { expand: ['payment_intent.latest_charge'] });
  } catch {
    throw new AppError(502, 'Could not reach the payment gateway');
  }

  const intent = typeof session.payment_intent === 'object' ? session.payment_intent : null;
  const charge = intent && typeof intent.latest_charge === 'object' ? intent.latest_charge : null;
  const brand = charge?.payment_method_details?.card?.brand;

  return {
    id: session.id,
    tranId: session.client_reference_id,
    status: session.status,
    paymentStatus: session.payment_status,
    amount: session.amount_total === null ? null : session.amount_total / 100,
    currency: session.currency ? session.currency.toUpperCase() : null,
    paymentIntentId: intent?.id ?? (typeof session.payment_intent === 'string' ? session.payment_intent : undefined),
    cardType: brand ? brand.toUpperCase() : charge?.payment_method_details?.type,
  };
}

/** Best effort: stops a cancelled session from being paid later. */
export async function expireCheckoutSession(sessionId: string): Promise<void> {
  try {
    await getStripe().checkout.sessions.expire(sessionId);
  } catch {
    // Already expired or completed; the caller has checked the payment status.
  }
}

export function constructWebhookEvent(rawBody: Buffer, signature: string | undefined): Stripe.Event {
  if (!config.stripe.webhookSecret) throw new AppError(503, 'Stripe webhook is not configured');
  if (!signature || !Buffer.isBuffer(rawBody)) throw new AppError(400, 'Invalid Stripe signature');
  try {
    return getStripe().webhooks.constructEvent(rawBody, signature, config.stripe.webhookSecret);
  } catch {
    throw new AppError(400, 'Invalid Stripe signature');
  }
}
