import { config } from '../../config';
import { validatePayment, type ValidatePaymentResult } from '../../lib/sslcommerz';
import { Batch } from '../batch/batch.model';
import { Order } from '../order/order.model';
import type { IPaymentWithBatchTitle } from './payment.interface';
import { Payment } from './payment.model';

interface CallbackFields {
  val_id?: string;
  tran_id?: string;
  status?: string;
  amount?: string;
  currency?: string;
  card_type?: string;
}

const parseCallbackBody = (body: unknown): CallbackFields => {
  if (typeof body !== 'object' || body === null) return {};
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

const processSuccessfulPayment = async (tranId: string, body: unknown): Promise<string> => {
  const callback = parseCallbackBody(body);
  const order = await Order.findOne({ tranId }).lean();
  if (!order) return redirectUrl('/payment/fail', { reason: 'unknown' });

  if (order.paymentStatus === 'paid' || order.status === 'confirmed') {
    return redirectUrl('/payment/success', { tranId: order.tranId });
  }

  let validation: ValidatePaymentResult | undefined;
  if (callback.val_id) {
    try {
      validation = await validatePayment(callback.val_id);
    } catch {
      validation = undefined;
    }
  }

  const isValid = Boolean(
    validation &&
      (validation.status === 'VALID' || validation.status === 'VALIDATED') &&
      validation.tran_id === order.tranId &&
      validation.currency === 'BDT' &&
      Math.abs(Number(validation.amount) - order.totalAmount) < 0.01,
  );

  if (!isValid || !validation) {
    const failedOrder = await Order.findOneAndUpdate(
      { _id: order._id, status: 'pending', paymentStatus: 'unpaid' },
      { status: 'failed' },
    );
    if (failedOrder) {
      const amount = validation && Number.isFinite(Number(validation.amount)) ? Number(validation.amount) : order.totalAmount;
      await Payment.create({
        orderId: order._id,
        batchId: order.batchId,
        tranId: order.tranId,
        valId: validation?.val_id ?? callback.val_id,
        amount,
        currency: validation?.currency ?? 'BDT',
        status: 'FAILED',
        cardType: validation?.card_type,
        buyerEmail: order.buyerEmail,
        operatorEmail: order.operatorEmail,
        cropName: order.cropName,
      });
    }
    return redirectUrl('/payment/fail', { tranId: order.tranId, batchId: String(order.batchId) });
  }

  // Claim first so the success callback and IPN cannot both process this order.
  const claimed = await Order.findOneAndUpdate(
    { _id: order._id, paymentStatus: 'unpaid' },
    { paymentStatus: 'paid' },
  );
  if (!claimed) return redirectUrl('/payment/success', { tranId: order.tranId });

  await Payment.create({
    orderId: order._id,
    batchId: order.batchId,
    tranId: order.tranId,
    valId: validation.val_id ?? callback.val_id,
    amount: Number(validation.amount),
    currency: validation.currency,
    status: 'VALID',
    cardType: validation.card_type,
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

export const handleSuccess = async (tranId: string, body: unknown): Promise<string> =>
  processSuccessfulPayment(tranId, body);

const processFailOrCancel = async (tranId: string, outcome: 'FAILED' | 'CANCELLED'): Promise<string> => {
  const path = outcome === 'FAILED' ? '/payment/fail' : '/payment/cancel';
  const order = await Order.findOne({ tranId }).lean();
  if (!order) return redirectUrl(path);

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
      buyerEmail: order.buyerEmail,
      operatorEmail: order.operatorEmail,
      cropName: order.cropName,
    });
  }

  return redirectUrl(path, { tranId: order.tranId, batchId: String(order.batchId) });
};

export const handleFail = async (tranId: string): Promise<string> => processFailOrCancel(tranId, 'FAILED');
export const handleCancel = async (tranId: string): Promise<string> => processFailOrCancel(tranId, 'CANCELLED');

export const handleIpn = async (body: unknown): Promise<void> => {
  try {
    const callback = parseCallbackBody(body);
    if (
      (callback.status === 'VALID' || callback.status === 'VALIDATED') &&
      callback.tran_id &&
      callback.val_id
    ) {
      await processSuccessfulPayment(callback.tran_id, body);
    }
  } catch {
    // SSLCommerz expects a 200 response; never surface IPN processing errors.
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
