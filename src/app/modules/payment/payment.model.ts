import { model, Schema } from 'mongoose';
import { PAYMENT_GATEWAYS, TRANSACTION_STATUS } from '../../utils/constants';
import type { IPayment } from './payment.interface';

const paymentSchema = new Schema<IPayment>(
  {
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', required: true },
    batchId: { type: Schema.Types.ObjectId, ref: 'Batch', required: true },
    tranId: { type: String, required: true, index: true },
    valId: String,
    amount: { type: Number, required: true },
    currency: { type: String, default: 'BDT' },
    status: { type: String, enum: TRANSACTION_STATUS, required: true },
    cardType: String,
    gateway: { type: String, enum: PAYMENT_GATEWAYS, default: 'sslcommerz' },
    buyerEmail: { type: String, required: true, lowercase: true },
    operatorEmail: { type: String, required: true, lowercase: true },
    cropName: { type: String, required: true },
  },
  { timestamps: true },
);

paymentSchema.index({ status: 1, createdAt: -1 });

export const Payment = model<IPayment>('Payment', paymentSchema);
