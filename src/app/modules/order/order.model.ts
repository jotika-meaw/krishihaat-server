import { model, Schema } from 'mongoose';
import { ORDER_STATUS, PAYMENT_GATEWAYS, PAYMENT_STATUS } from '../../utils/constants';
import type { IOrder } from './order.interface';

const orderSchema = new Schema<IOrder>(
  {
    batchId: { type: Schema.Types.ObjectId, ref: 'Batch', required: true },
    batchTitle: { type: String, required: true },
    cropName: { type: String, required: true },
    image: { type: String, required: true },
    harvestDate: { type: Date, required: true },
    operatorEmail: { type: String, required: true, lowercase: true },
    farmName: { type: String, required: true },
    buyerName: { type: String, required: true },
    buyerEmail: { type: String, required: true, lowercase: true },
    buyerPhone: { type: String, required: true },
    deliveryAddress: { type: String, required: true },
    deliveryDistrict: { type: String, required: true },
    quantityKg: {
      type: Number,
      required: true,
      min: 1,
      validate: { validator: Number.isInteger, message: 'Quantity must be a whole number of kg' },
    },
    pricePerKg: { type: Number, required: true },
    deliveryCharge: { type: Number, required: true },
    totalAmount: { type: Number, required: true },
    status: { type: String, enum: ORDER_STATUS, default: 'pending' },
    paymentStatus: { type: String, enum: PAYMENT_STATUS, default: 'unpaid' },
    tranId: { type: String, required: true, unique: true },
    paymentGateway: { type: String, enum: PAYMENT_GATEWAYS, default: 'sslcommerz' },
    gatewaySessionId: String,
  },
  { timestamps: true },
);

orderSchema.index({ buyerEmail: 1, createdAt: -1 });
orderSchema.index({ batchId: 1, status: 1 });

export const Order = model<IOrder>('Order', orderSchema);
