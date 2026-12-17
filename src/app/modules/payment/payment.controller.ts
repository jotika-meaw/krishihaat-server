import { catchAsync } from '../../utils/catchAsync';
import { sendResponse } from '../../utils/sendResponse';
import * as PaymentService from './payment.service';

// SSLCommerz callbacks redirect the browser back to the client's /payment/* pages.
export const success = catchAsync(async (req, res) => {
  res.redirect(303, await PaymentService.handleSuccess(String(req.params.tranId), req.body));
});
export const fail = catchAsync(async (req, res) => {
  res.redirect(303, await PaymentService.handleFail(String(req.params.tranId)));
});
export const cancel = catchAsync(async (req, res) => {
  res.redirect(303, await PaymentService.handleCancel(String(req.params.tranId)));
});
export const ipn = catchAsync(async (req, res) => {
  await PaymentService.handleIpn(req.body);
  res.status(200).end();
});
// Stripe Checkout returns the browser here with a GET; the session is checked on the server.
export const stripeSuccess = catchAsync(async (req, res) => {
  res.redirect(303, await PaymentService.handleStripeSuccess(String(req.params.tranId)));
});
export const stripeCancel = catchAsync(async (req, res) => {
  res.redirect(303, await PaymentService.handleStripeCancel(String(req.params.tranId)));
});
// req.body is the raw Buffer here (express.raw in app.ts) so the signature can be checked.
export const stripeWebhook = catchAsync(async (req, res) => {
  await PaymentService.handleStripeWebhook(req.body, req.header('stripe-signature'));
  res.status(200).json({ received: true });
});
export const getMyPayments = catchAsync(async (req, res) => {
  const data = await PaymentService.getMyPayments(req.user!.email);
  sendResponse(res, { message: 'Payments loaded', data });
});
