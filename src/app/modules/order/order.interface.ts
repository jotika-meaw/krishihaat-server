import type { Types } from 'mongoose';
import type { OrderStatus, PaymentStatus } from '../../utils/constants';

export interface CreateOrderBody {
  batchId: string;
  buyerPhone: string;
  deliveryAddress: string;
  deliveryDistrict: string;
  quantityKg: number;
}

export interface MyOrdersQuery {
  status?: OrderStatus;
}

export interface IOrder {
  batchId: Types.ObjectId;
  batchTitle: string;
  cropName: string;
  image: string;
  harvestDate: Date;
  operatorEmail: string;
  farmName: string;
  buyerName: string;
  buyerEmail: string;
  buyerPhone: string;
  deliveryAddress: string;
  deliveryDistrict: string;
  quantityKg: number;
  pricePerKg: number;
  deliveryCharge: number;
  totalAmount: number;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  tranId: string;
  createdAt: Date;
  updatedAt: Date;
}
