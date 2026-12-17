import crypto from 'node:crypto';
import { Types } from 'mongoose';
import { config } from '../../config';
import { initPayment } from '../../lib/sslcommerz';
import { createCheckoutSession } from '../../lib/stripe';
import { AppError } from '../../utils/AppError';
import { ORDER_STATUS } from '../../utils/constants';
import { Batch } from '../batch/batch.model';
import { User } from '../user/user.model';
import type { CreateOrderBody, MyOrdersQuery } from './order.interface';
import { Order } from './order.model';

export const createOrder = async (email: string, data: CreateOrderBody) => {
  const buyerEmail = email.toLowerCase();
  if (!Types.ObjectId.isValid(data.batchId)) throw new AppError(404, 'Batch not found');
  const batch = await Batch.findById(data.batchId).lean();
  if (!batch) throw new AppError(404, 'Batch not found');
  if (batch.status !== 'open') throw new AppError(400, 'This batch is not open for orders');
  if (new Date(batch.harvestDate).getTime() <= Date.now()) {
    throw new AppError(400, 'This batch harvest date has passed');
  }
  if (batch.availableKg <= 0) throw new AppError(400, 'This batch is sold out');

  if (
    !Number.isInteger(data.quantityKg) ||
    data.quantityKg < batch.minOrderKg ||
    data.quantityKg > batch.availableKg
  ) {
    throw new AppError(
      400,
      `Quantity must be a whole number between ${batch.minOrderKg} and ${batch.availableKg} kg`,
    );
  }

  const user = await User.findOne({ email: buyerEmail }).lean();
  if (!user) throw new AppError(404, 'Buyer account not found');

  const totalAmount = data.quantityKg * batch.pricePerKg + batch.deliveryCharge;
  const tranId = 'KH-' + crypto.randomBytes(16).toString('hex').toUpperCase();

  const order = await Order.create({
    batchId: batch._id,
    batchTitle: batch.title,
    cropName: batch.cropName,
    image: batch.image,
    harvestDate: batch.harvestDate,
    operatorEmail: batch.operatorEmail,
    farmName: batch.farmName,
    buyerName: user.name,
    buyerEmail,
    buyerPhone: data.buyerPhone,
    deliveryAddress: data.deliveryAddress,
    deliveryDistrict: data.deliveryDistrict,
    quantityKg: data.quantityKg,
    pricePerKg: batch.pricePerKg,
    deliveryCharge: batch.deliveryCharge,
    totalAmount,
    status: 'pending',
    paymentStatus: 'unpaid',
    tranId,
    paymentGateway: config.paymentProvider,
  });

  let gatewayUrl: string;
  try {
    if (config.paymentProvider === 'stripe') {
      const session = await createCheckoutSession({
        totalAmount,
        tranId,
        orderId: String(order._id),
        productName: batch.title,
        description: `${data.quantityKg} kg × BDT ${batch.pricePerKg}/kg + BDT ${batch.deliveryCharge} delivery`,
        customerEmail: buyerEmail,
      });
      await Order.findByIdAndUpdate(order._id, { gatewaySessionId: session.id });
      gatewayUrl = session.url;
    } else {
      gatewayUrl = await initPayment({
        totalAmount,
        tranId,
        productName: batch.title,
        customerName: user.name,
        customerEmail: buyerEmail,
        customerAddress: data.deliveryAddress,
        customerCity: data.deliveryDistrict,
        customerPhone: data.buyerPhone,
        shippingName: user.name,
        shippingAddress: data.deliveryAddress,
        shippingCity: data.deliveryDistrict,
      });
    }
  } catch (err) {
    await Order.findByIdAndUpdate(order._id, { status: 'failed' });
    throw err;
  }

  return { orderId: String(order._id), tranId, gatewayUrl };
};

export const getMyOrders = async (email: string, query: MyOrdersQuery = {}) => {
  const filter: { buyerEmail: string; status?: string } = { buyerEmail: email.toLowerCase() };
  const status = (query as { status?: unknown } | undefined)?.status;
  if (status !== undefined) {
    if (typeof status !== 'string' || !(ORDER_STATUS as readonly string[]).includes(status)) {
      throw new AppError(400, 'Invalid order status');
    }
    filter.status = status;
  }
  return Order.find(filter).sort({ createdAt: -1 }).limit(200).lean();
};

export const getOrderById = async (email: string, id: string) => {
  if (!Types.ObjectId.isValid(id)) throw new AppError(404, 'Order not found');
  const buyerEmail = email.toLowerCase();
  const order = await Order.findOne({
    _id: id,
    $or: [{ buyerEmail }, { operatorEmail: buyerEmail }],
  }).lean();
  if (!order) throw new AppError(404, 'Order not found');
  return order;
};

export const getOrderByTranId = async (email: string, tranId: string) => {
  const buyerEmail = email.toLowerCase();
  const order = await Order.findOne({
    tranId,
    $or: [{ buyerEmail }, { operatorEmail: buyerEmail }],
  }).lean();
  if (!order) throw new AppError(404, 'Order not found');
  return order;
};
