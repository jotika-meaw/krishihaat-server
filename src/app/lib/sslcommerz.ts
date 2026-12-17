import { config } from '../config';
import { AppError } from '../utils/AppError';

export interface InitPaymentParams {
  totalAmount: number;
  tranId: string;
  productName: string;
  customerName: string;
  customerEmail: string;
  customerAddress: string;
  customerCity: string;
  customerPhone: string;
  shippingName?: string;
  shippingAddress?: string;
  shippingCity?: string;
}

export interface ValidatePaymentResult {
  status: string;
  tran_id: string;
  amount: string;
  currency: string;
  card_type?: string;
  val_id?: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const getGateway = () => {
  if (!config.sslcommerz.storeId || !config.sslcommerz.storePassword) {
    throw new AppError(503, 'Payment gateway is not configured');
  }
  return {
    baseUrl:
      config.sslcommerz.baseUrl ??
      (config.sslcommerz.isLive ? 'https://securepay.sslcommerz.com' : 'https://sandbox.sslcommerz.com'),
    storeId: config.sslcommerz.storeId,
    storePassword: config.sslcommerz.storePassword,
  };
};

export async function initPayment(p: InitPaymentParams): Promise<string> {
  const { baseUrl, storeId, storePassword } = getGateway();

  const form = new URLSearchParams({
    store_id: storeId,
    store_passwd: storePassword,
    total_amount: String(p.totalAmount),
    currency: 'BDT',
    tran_id: p.tranId,
    success_url: `${config.serverUrl}/api/payments/success/${p.tranId}`,
    fail_url: `${config.serverUrl}/api/payments/fail/${p.tranId}`,
    cancel_url: `${config.serverUrl}/api/payments/cancel/${p.tranId}`,
    ipn_url: `${config.serverUrl}/api/payments/ipn`,
    shipping_method: 'Courier',
    product_name: p.productName,
    product_category: 'Agriculture',
    product_profile: 'physical-goods',
    cus_name: p.customerName,
    cus_email: p.customerEmail,
    cus_add1: p.customerAddress,
    cus_city: p.customerCity,
    cus_postcode: '1000',
    cus_country: 'Bangladesh',
    cus_phone: p.customerPhone,
    ship_name: p.shippingName ?? p.customerName,
    ship_add1: p.shippingAddress ?? p.customerAddress,
    ship_city: p.shippingCity ?? p.customerCity,
    ship_postcode: '1000',
    ship_country: 'Bangladesh',
  });

  let res: Response;
  try {
    res = await fetch(`${baseUrl}/gwprocess/v4/api.php`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form,
    });
  } catch {
    throw new AppError(502, 'Could not reach the payment gateway');
  }

  let data: unknown;
  try {
    data = await res.json();
  } catch {
    throw new AppError(502, 'Payment gateway returned an invalid response');
  }

  if (!isRecord(data) || data.status !== 'SUCCESS' || typeof data.GatewayPageURL !== 'string' || !data.GatewayPageURL) {
    throw new AppError(502, 'Payment gateway rejected the payment');
  }
  return data.GatewayPageURL;
}

export async function validatePayment(valId: string): Promise<ValidatePaymentResult> {
  const { baseUrl, storeId, storePassword } = getGateway();

  const query = new URLSearchParams({
    val_id: valId,
    store_id: storeId,
    store_passwd: storePassword,
    format: 'json',
  });

  let res: Response;
  try {
    res = await fetch(`${baseUrl}/validator/api/validationserverAPI.php?${query.toString()}`);
  } catch {
    throw new AppError(502, 'Could not reach the payment gateway');
  }

  let data: unknown;
  try {
    data = await res.json();
  } catch {
    throw new AppError(502, 'Payment gateway returned an invalid response');
  }

  if (!isRecord(data)) {
    throw new AppError(502, 'Payment gateway returned an invalid response');
  }
  return data as unknown as ValidatePaymentResult;
}
