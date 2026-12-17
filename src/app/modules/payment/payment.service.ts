import type { Types } from 'mongoose';
import { config } from '../../config';
import { validatePayment, type ValidatePaymentResult } from '../../lib/sslcommerz';
import {
  constructWebhookEvent,
  expireCheckoutSession,
  retrieveCheckoutSession,
  type StripeCheckoutResult,
} from '../../lib/stripe';
import type { PaymentGateway } from '../../utils/constants';
import { Batch } from '../batch/batch.model';
import type { IOrder } from '../order/order.interface';
import { Order } from '../order/order.model';
import type { IPaymentWithBatchTitle } from './payment.interface';
import { Payment } from './payment.model';

type OrderDoc = IOrder & { _id: Types.ObjectId };

/** The gateway's answer about one payment, already checked against the order. */
interface Verification {
  valid: boolean;
  amount?: number;
  currency?: string;
  valId?: string;
  cardType?: string;
}

interface CallbackFields {
  val_id?: string;
  tran_id?: string;
  status?: string;
  amount?: string;
  currency?: string;
  card_type?: string;
}

const parseCallbackBody = (body: unknown): CallbackFields => {
  if (typeof body !== 'object' || body === null || Buffer.isBuffer(body)) return {};
  const record = body as Record<string, unknown>;
  const pick = (...keys: string[]): string | undefined => {
    for (const key of keys) {
      const value = record[key];
      if (typeof value === 'string' && value) return value;
      if (typeof value === 'number' && Number.isFinite(value)) return String(value);
    }
    return undefined;
  };
  return {
    val_id: pick('val_id', 'valId'),
    tran_id: pick('tran_id', 'tranId'),
    status: pick('status'),
    amount: pick('amount'),
    currency: pick('currency'),
    card_type: pick('card_type', 'cardType'),
  };
};

const redirectUrl = (path: string, params?: Record<string, string>): string => {
  const clientUrl = config.clientUrls[0];
  const query = params ? `?${new URLSearchParams(params).toString()}` : '';
  return `${clientUrl}${path}${query}`;
};

const gatewayOf = (order: OrderDoc): PaymentGateway => order.paymentGateway ?? 'sslcommerz';

const sameAmount = (amount: number | null | undefined, order: OrderDoc) =>
  typeof amount === 'number' && Number.isFinite(amount) && Math.abs(amount - order.totalAmount) < 0.01;

/**
 * Settles an order after the gateway says it was paid. Shared by SSLCommerz and Stripe:
 * an invalid payment fails the order; a valid one is claimed once, recorded as VALID, and
 * reduces availableKg with one atomic conditional update so a batch can never be oversold.
 */
const settleOrder = async (order: OrderDoc, verification: Verification | undefined): Promise<string> => {
  const gateway = gatewayOf(order);

  if (!verification?.valid) {
    const failedOrder = await Order.findOneAndUpdate(
      { _id: order._id, status: 'pending', paymentStatus: 'unpaid' },
      { status: 'failed' },
    );
    if (failedOrder) {
      await Payment.create({
        orderId: order._id,
        batchId: order.batchId,
        tranId: order.tranId,
        valId: verification?.valId,
        amount: verification?.amount ?? order.totalAmount,
        currency: verification?.currency ?? 'BDT',
        status: 'FAILED',
        cardType: verification?.cardType,
        gateway,
        buyerEmail: order.buyerEmail,
        operatorEmail: order.operatorEmail,
        cropName: order.cropName,
      });
    }
    return redirectUrl('/payment/fail', { tranId: order.tranId, batchId: String(order.batchId) });
  }

  // Claim first so the redirect and the IPN/webhook cannot both process this order.
  const claimed = await Order.findOneAndUpdate(
    { _id: order._id, paymentStatus: 'unpaid' },
    { paymentStatus: 'paid' },
  );
  if (!claimed) return redirectUrl('/payment/success', { tranId: order.tranId });

  await Payment.create({
    orderId: order._id,
    batchId: order.batchId,
    tranId: order.tranId,
    valId: verification.valId,
    amount: verification.amount ?? order.totalAmount,
    currency: verification.currency ?? 'BDT',
    status: 'VALID',
    cardType: verification.cardType,
    gateway,
    buyerEmail: order.buyerEmail,
    operatorEmail: order.operatorEmail,
    cropName: order.cropName,
  });

  const updatedBatch = await Batch.findOneAndUpdate(
    { _id: order.batchId, status: 'open', availableKg: { $gte: order.quantityKg } },
    { $inc: { availableKg: -order.quantityKg } },
    { new: true },
  );

  if (updatedBatch) {
    await Order.findByIdAndUpdate(order._id, { status: 'confirmed' });
    return redirectUrl('/payment/success', { tranId: order.tranId });
  }

  await Order.findByIdAndUpdate(order._id, { status: 'cancelled', paymentStatus: 'refund_pending' });
  return redirectUrl('/payment/success', { tranId: order.tranId, soldOut: '1' });
};

const alreadyPaid = (order: OrderDoc) => order.paymentStatus === 'paid' || order.status === 'confirmed';

/* ----------------------------- SSLCommerz ----------------------------- */

const verifySslcommerz = async (order: OrderDoc, body: unknown): Promise<Verification> => {
  const callback = parseCallbackBody(body);
  let validation: ValidatePaymentResult | undefined;
  if (callback.val_id) {
    try {
      validation = await validatePayment(callback.val_id);
    } catch {
      validation = undefined;
    }
  }
  if (!validation) return { valid: false, valId: callback.val_id };

  const amount = Number(validation.amount);
  return {
    valid:
      (validation.status === 'VALID' || validation.status === 'VALIDATED') &&
      validation.tran_id === order.tranId &&
      validation.currency === 'BDT' &&
      sameAmount(amount, order),
    amount: Number.isFinite(amount) ? amount : undefined,
    currency: validation.currency,
    valId: validation.val_id ?? callback.val_id,
    cardType: validation.card_type,
  };
};

/** Orders made before the gateway field existed have no paymentGateway and are SSLCommerz orders. */
const findSslcommerzOrder = (tranId: string) =>
  Order.findOne({ tranId, paymentGateway: { $ne: 'stripe' } }).lean<OrderDoc>();

const processSslcommerzSuccess = async (tranId: string, body: unknown): Promise<string> => {
  const order = await findSslcommerzOrder(tranId);
  if (!order) return redirectUrl('/payment/fail', { reason: 'unknown' });
  if (alreadyPaid(order)) return redirectUrl('/payment/success', { tranId: order.tranId });
  return settleOrder(order, await verifySslcommerz(order, body));
};

export const handleSuccess = async (tranId: string, body: unknown): Promise<string> =>
  processSslcommerzSuccess(tranId, body);

const failOrCancelOrder = async (order: OrderDoc, outcome: 'FAILED' | 'CANCELLED'): Promise<string> => {
  const path = outcome === 'FAILED' ? '/payment/fail' : '/payment/cancel';

  const failedOrder = await Order.findOneAndUpdate(
    { _id: order._id, status: 'pending', paymentStatus: 'unpaid' },
    { status: 'failed' },
  );
  if (failedOrder) {
    await Payment.create({
      orderId: order._id,
      batchId: order.batchId,
      tranId: order.tranId,
      amount: order.totalAmount,
      currency: 'BDT',
      status: outcome,
      gateway: gatewayOf(order),
      buyerEmail: order.buyerEmail,
      operatorEmail: order.operatorEmail,
      cropName: order.cropName,
    });
  }

  return redirectUrl(path, { tranId: order.tranId, batchId: String(order.batchId) });
};

const processSslcommerzFailOrCancel = async (tranId: string, outcome: 'FAILED' | 'CANCELLED'): Promise<string> => {
  const order = await findSslcommerzOrder(tranId);
  if (!order) return redirectUrl(outcome === 'FAILED' ? '/payment/fail' : '/payment/cancel');
  return failOrCancelOrder(order, outcome);
};

export const handleFail = async (tranId: string): Promise<string> => processSslcommerzFailOrCancel(tranId, 'FAILED');
export const handleCancel = async (tranId: string): Promise<string> =>
  processSslcommerzFailOrCancel(tranId, 'CANCELLED');

export const handleIpn = async (body: unknown): Promise<void> => {
  try {
    const callback = parseCallbackBody(body);
    if (
      (callback.status === 'VALID' || callback.status === 'VALIDATED') &&
      callback.tran_id &&
      callback.val_id
    ) {
      await processSslcommerzSuccess(callback.tran_id, body);
    }
  } catch {
    // SSLCommerz expects a 200 response; never surface IPN processing errors.
  }
};

/* ------------------------------- Stripe ------------------------------- */

const verifyStripe = (order: OrderDoc, session: StripeCheckoutResult): Verification => ({
  valid:
    session.id === order.gatewaySessionId &&
    session.tranId === order.tranId &&
    session.status === 'complete' &&
    session.paymentStatus === 'paid' &&
    session.currency === 'BDT' &&
    sameAmount(session.amount, order),
  amount: session.amount ?? undefined,
  currency: session.currency ?? undefined,
  valId: session.paymentIntentId ?? session.id,
  cardType: session.cardType,
});

const findStripeOrder = (tranId: string) =>
  Order.findOne({ tranId, paymentGateway: 'stripe' }).lean<OrderDoc>();

/**
 * Stripe's success_url. The query string is never trusted: the session id saved on the order
 * is looked up with the Stripe API, like the SSLCommerz Validation API.
 */
export const handleStripeSuccess = async (tranId: string): Promise<string> => {
  const order = await findStripeOrder(tranId);
  if (!order) return redirectUrl('/payment/fail', { reason: 'unknown' });
  if (alreadyPaid(order)) return redirectUrl('/payment/success', { tranId: order.tranId });
  if (!order.gatewaySessionId) return settleOrder(order, undefined);

  let session: StripeCheckoutResult | undefined;
  try {
    session = await retrieveCheckoutSession(order.gatewaySessionId);
  } catch {
    session = undefined;
  }
  return settleOrder(order, session ? verifyStripe(order, session) : undefined);
};

/** Stripe's cancel_url: the buyer left Checkout without paying. */
export const handleStripeCancel = async (tranId: string): Promise<string> => {
  const order = await findStripeOrder(tranId);
  if (!order) return redirectUrl('/payment/cancel');
  if (alreadyPaid(order)) return redirectUrl('/payment/success', { tranId: order.tranId });

  if (order.gatewaySessionId) {
    try {
      const session = await retrieveCheckoutSession(order.gatewaySessionId);
      // Paid in another tab before coming back here: settle instead of cancelling.
      if (session.paymentStatus === 'paid') return settleOrder(order, verifyStripe(order, session));
    } catch {
      // Could not reach Stripe: still cancel, and expire the session below so it cannot be paid later.
    }
    await expireCheckoutSession(order.gatewaySessionId);
  }
  return failOrCancelOrder(order, 'CANCELLED');
};

/** Stripe webhook: a signed backup for the redirects, like the SSLCommerz IPN. */
export const handleStripeWebhook = async (rawBody: Buffer, signature: string | undefined): Promise<void> => {
  const event = constructWebhookEvent(rawBody, signature);
  if (!event.type.startsWith('checkout.session.')) return;

  const session = event.data.object as { client_reference_id?: string | null };
  const tranId = session.client_reference_id;
  if (!tranId) return;

  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded':
      await handleStripeSuccess(tranId);
      break;
    case 'checkout.session.expired':
    case 'checkout.session.async_payment_failed': {
      const order = await findStripeOrder(tranId);
      if (order) await failOrCancelOrder(order, 'FAILED');
      break;
    }
    default:
      break;
  }
};

export const getMyPayments = async (email: string): Promise<IPaymentWithBatchTitle[]> => {
  return Payment.aggregate<IPaymentWithBatchTitle>([
    { $match: { buyerEmail: email.toLowerCase() } },
    { $sort: { createdAt: -1 } },
    { $limit: 200 },
    {
      $lookup: {
        from: 'orders',
        localField: 'orderId',
        foreignField: '_id',
        as: 'order',
      },
    },
    { $unwind: { path: '$order', preserveNullAndEmptyArrays: true } },
    { $addFields: { batchTitle: '$order.batchTitle' } },
    { $project: { order: 0 } },
  ]);
};
