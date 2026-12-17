import type { Types } from 'mongoose';
import type { PaymentGateway, TransactionStatus } from '../../utils/constants';

export interface IPayment {
  orderId: Types.ObjectId;
  batchId: Types.ObjectId;
  tranId: string;
  valId?: string;
  amount: number;
  currency: string;
  status: TransactionStatus;
  cardType?: string;
  gateway: PaymentGateway;
  buyerEmail: string;
  operatorEmail: string;
  cropName: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface IPaymentWithBatchTitle extends IPayment {
  batchTitle?: string;
}
