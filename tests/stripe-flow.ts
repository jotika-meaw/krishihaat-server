/**
 * Stripe Checkout tests against an in-memory MongoDB and a fake Stripe API.
 * Covers: session creation with the server total, verified success, replay/webhook idempotency,
 * tampered amount, wrong session, cancel (and cancel after paying), signed webhooks,
 * the last-kilo race, and gateway separation from the SSLCommerz callbacks.
 * Run: npm run test:stripe
 */
import { execFileSync } from 'node:child_process';
import http from 'node:http';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Stripe from 'stripe';

const AUTH_PORT = 4987;
const STRIPE_PORT = 4988;
const API_PORT = 5087;
const AUTH_URL = `http://localhost:${AUTH_PORT}`;
const CLIENT = 'http://localhost:3000';
const WEBHOOK_SECRET = 'whsec_test_secret';
let failures = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (!ok) failures += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};

// Fake Stripe: keeps each Checkout Session; tests flip it to paid, tamper with it, etc.
interface FakeSession {
  id: string; client_reference_id: string; amount_total: number; currency: string;
  status: string; payment_status: string; success_url: string; cancel_url: string;
}
const sessions = new Map<string, FakeSession>();
let seq = 0;
const sessionJson = (s: FakeSession) => ({
  object: 'checkout.session', ...s, url: `https://checkout.stripe.test/${s.id}`,
  payment_intent: s.payment_status === 'paid'
    ? { id: `pi_${s.id}`, object: 'payment_intent', latest_charge: { id: `ch_${s.id}`, object: 'charge', payment_method_details: { type: 'card', card: { brand: 'visa' } } } }
    : null,
});
const fakeStripe = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const url = new URL(req.url ?? '/', `http://localhost:${STRIPE_PORT}`);
    const send = (code: number, data: unknown) => { res.statusCode = code; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(data)); };
    const f = new URLSearchParams(body);
    if (req.method === 'POST' && url.pathname === '/v1/checkout/sessions') {
      const s: FakeSession = {
        id: `cs_test_${++seq}`, client_reference_id: f.get('client_reference_id') ?? '',
        amount_total: Number(f.get('line_items[0][price_data][unit_amount]')), currency: f.get('line_items[0][price_data][currency]') ?? '',
        status: 'open', payment_status: 'unpaid', success_url: f.get('success_url') ?? '', cancel_url: f.get('cancel_url') ?? '',
      };
      sessions.set(s.id, s);
      return send(200, sessionJson(s));
    }
    const m = url.pathname.match(/^\/v1\/checkout\/sessions\/([^/]+)(\/expire)?$/);
    const s = m && sessions.get(m[1]);
    if (!s) return send(404, { error: { type: 'invalid_request_error', message: 'No such session' } });
    if (m[2]) {
      if (s.status !== 'open') return send(400, { error: { type: 'invalid_request_error', message: 'Session is not open' } });
      s.status = 'expired';
    }
    return send(200, sessionJson(s));
  });
});

async function main() {
  const mongo = await MongoMemoryServer.create();
  const env = {
    ...process.env, NODE_ENV: 'test', DATABASE_URL: mongo.getUri('krishihaat'), BETTER_AUTH_URL: AUTH_URL, CLIENT_URLS: CLIENT,
    SERVER_URL: `http://localhost:${API_PORT}`, PAYMENT_PROVIDER: 'stripe', STRIPE_SECRET_KEY: 'sk_test_fake',
    STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET, STRIPE_API_BASE: `http://localhost:${STRIPE_PORT}`,
  };
  Object.assign(process.env, env);
  fakeStripe.listen(STRIPE_PORT);

  const { publicKey, privateKey } = await generateKeyPair('EdDSA', { crv: 'Ed25519' });
  const jwk = { ...(await exportJWK(publicKey)), kid: 'test', alg: 'EdDSA' };
  const authServer = http.createServer((_q, r) => r.end(JSON.stringify({ keys: [jwk] }))).listen(AUTH_PORT);
  const token = (email: string, role: string) =>
    new SignJWT({ email, role }).setProtectedHeader({ alg: 'EdDSA', kid: 'test' }).setSubject(email)
      .setIssuer(AUTH_URL).setAudience(AUTH_URL).setExpirationTime('1h').sign(privateKey);

  execFileSync(process.execPath, ['--import', 'tsx', 'src/scripts/seed.ts'], { env, stdio: 'ignore' });
  const { default: app } = await import('../src/app');
  const { connectDB } = await import('../src/app/lib/db');
  const { Batch } = await import('../src/app/modules/batch/batch.model');
  const { Order } = await import('../src/app/modules/order/order.model');
  const { Payment } = await import('../src/app/modules/payment/payment.model');
  await connectDB();
  const server = app.listen(API_PORT);

  const call = async (path: string, o: { method?: string; token?: string; body?: unknown; raw?: string; headers?: Record<string, string> } = {}) => {
    const res = await fetch(`http://localhost:${API_PORT}${path}`, {
      method: o.method ?? 'GET',
      redirect: 'manual',
      headers: { 'content-type': 'application/json', ...(o.token ? { authorization: `Bearer ${o.token}` } : {}), ...o.headers },
      body: o.raw ?? (o.body ? JSON.stringify(o.body) : undefined),
    });
    const text = await res.text();
    let json: Record<string, any> = {};
    try { json = JSON.parse(text); } catch { /* redirects have no JSON */ }
    return { status: res.status, json, location: res.headers.get('location') ?? '' };
  };
  const signer = new Stripe('sk_test_fake');
  const webhook = (type: string, tranId: string, signature?: string) => {
    const payload = JSON.stringify({ id: `evt_${++seq}`, object: 'event', type, data: { object: { object: 'checkout.session', client_reference_id: tranId } } });
    const sig = signature ?? signer.webhooks.generateTestHeaderString({ payload, secret: WEBHOOK_SECRET });
    return call('/api/payments/stripe/webhook', { method: 'POST', raw: payload, headers: { 'stripe-signature': sig } });
  };

  const buyer = await token('user@krishihaat.com', 'user');
  const buyer2 = await token('user2@krishihaat.com', 'user');
  const op = await token('operator@krishihaat.com', 'operator');
  const orderBody = (batchId: string, quantityKg: number) => ({ batchId, buyerPhone: '01712345678', deliveryAddress: 'House 7, Road 3, Mirpur 10', deliveryDistrict: 'Dhaka', quantityKg });
  const newOrder = async (batchId: string, kg: number, t = buyer) => {
    const r = await call('/api/orders', { method: 'POST', token: t, body: orderBody(batchId, kg) });
    const tranId = r.json.data?.tranId as string;
    const order = await Order.findOne({ tranId }).lean();
    return { r, tranId, order, session: sessions.get(order?.gatewaySessionId ?? '') };
  };
  const pay = (s?: FakeSession) => { if (s) { s.status = 'complete'; s.payment_status = 'paid'; } };

  // --- Session creation ---
  const himsagar = (await Batch.findOne({ title: /Himsagar Mango, early/ }).lean())!;
  const hid = String(himsagar._id);
  const o1 = await newOrder(hid, 5);
  check('create order returns the Stripe Checkout URL', o1.r.status === 201 && o1.r.json.data?.gatewayUrl === `https://checkout.stripe.test/${o1.session?.id}`, o1.r.json.message);
  check('order saved pending/unpaid as a Stripe order', o1.order?.status === 'pending' && o1.order?.paymentStatus === 'unpaid' && o1.order?.paymentGateway === 'stripe' && Boolean(o1.order?.gatewaySessionId));
  check('Stripe got the server total in poisha, BDT', o1.session?.amount_total === (5 * 120 + 150) * 100 && o1.session?.currency === 'bdt', `${o1.session?.amount_total}`);
  check('success/cancel URLs point at this server', o1.session?.success_url === `http://localhost:${API_PORT}/api/payments/stripe/success/${o1.tranId}` && o1.session?.cancel_url.endsWith(`/stripe/cancel/${o1.tranId}`));

  // --- Verified success ---
  pay(o1.session);
  let r = await call(`/api/payments/stripe/success/${o1.tranId}`);
  let order = await Order.findOne({ tranId: o1.tranId }).lean();
  let batch = await Batch.findById(hid).lean();
  const valid = await Payment.findOne({ tranId: o1.tranId, status: 'VALID' }).lean();
  check('paid session redirects to client success', r.status === 303 && r.location === `${CLIENT}/payment/success?tranId=${o1.tranId}`, r.location);
  check('order confirmed and paid', order?.status === 'confirmed' && order?.paymentStatus === 'paid');
  check('stock reduced by 5 kg', batch?.availableKg === himsagar.availableKg - 5, `${batch?.availableKg}`);
  check('VALID payment with intent id and card brand', valid?.gateway === 'stripe' && valid?.valId === `pi_${o1.session?.id}` && valid?.cardType === 'VISA' && valid?.amount === 750);

  // --- Idempotency ---
  await call(`/api/payments/stripe/success/${o1.tranId}`);
  await webhook('checkout.session.completed', o1.tranId);
  batch = await Batch.findById(hid).lean();
  check('replayed success + webhook change nothing', batch?.availableKg === himsagar.availableKg - 5 && (await Payment.countDocuments({ tranId: o1.tranId })) === 1);

  // --- Unpaid, tampered and wrong sessions fail ---
  const o2 = await newOrder(hid, 5);
  r = await call(`/api/payments/stripe/success/${o2.tranId}`);
  check('unpaid session is rejected', r.location.startsWith(`${CLIENT}/payment/fail`) && (await Order.findOne({ tranId: o2.tranId }).lean())?.status === 'failed' && (await Payment.countDocuments({ tranId: o2.tranId, status: 'FAILED' })) === 1, r.location);
  const o3 = await newOrder(hid, 6);
  pay(o3.session); o3.session!.amount_total = 100;
  r = await call(`/api/payments/stripe/success/${o3.tranId}`);
  order = await Order.findOne({ tranId: o3.tranId }).lean();
  check('amount mismatch is rejected', r.location.startsWith(`${CLIENT}/payment/fail`) && order?.status === 'failed' && order?.paymentStatus === 'unpaid');
  const o4 = await newOrder(hid, 5);
  pay(o4.session); o4.session!.client_reference_id = o1.tranId;
  r = await call(`/api/payments/stripe/success/${o4.tranId}`);
  check('session for another order is rejected', r.location.startsWith(`${CLIENT}/payment/fail`));
  batch = await Batch.findById(hid).lean();
  check('rejected payments do not touch stock', batch?.availableKg === himsagar.availableKg - 5);

  // --- Cancel ---
  const o5 = await newOrder(hid, 5);
  r = await call(`/api/payments/stripe/cancel/${o5.tranId}`);
  check('cancel records CANCELLED and fails the order', r.location.startsWith(`${CLIENT}/payment/cancel`) && (await Order.findOne({ tranId: o5.tranId }).lean())?.status === 'failed' && (await Payment.countDocuments({ tranId: o5.tranId, status: 'CANCELLED' })) === 1, r.location);
  check('cancelled session is expired on Stripe', o5.session?.status === 'expired');
  const o6 = await newOrder(hid, 5);
  pay(o6.session);
  r = await call(`/api/payments/stripe/cancel/${o6.tranId}`);
  check('cancel after paying settles the order instead', r.location.startsWith(`${CLIENT}/payment/success`) && (await Order.findOne({ tranId: o6.tranId }).lean())?.status === 'confirmed', r.location);

  // --- Webhooks ---
  const o7 = await newOrder(hid, 5);
  pay(o7.session);
  r = await webhook('checkout.session.completed', o7.tranId, 't=1,v1=bad');
  check('webhook with a bad signature is refused', r.status === 400 && (await Order.findOne({ tranId: o7.tranId }).lean())?.status === 'pending', String(r.status));
  r = await webhook('checkout.session.completed', o7.tranId);
  check('signed completed webhook confirms the order', r.status === 200 && (await Order.findOne({ tranId: o7.tranId }).lean())?.status === 'confirmed', String(r.status));
  const o8 = await newOrder(hid, 5);
  r = await webhook('checkout.session.expired', o8.tranId);
  check('expired webhook fails the order with a FAILED record', r.status === 200 && (await Order.findOne({ tranId: o8.tranId }).lean())?.status === 'failed' && (await Payment.countDocuments({ tranId: o8.tranId, status: 'FAILED' })) === 1);

  // --- Gateway separation ---
  const o9 = await newOrder(hid, 5);
  await call(`/api/payments/cancel/${o9.tranId}`, { method: 'POST', body: { tran_id: o9.tranId } });
  check('SSLCommerz cancel URL cannot touch a Stripe order', (await Order.findOne({ tranId: o9.tranId }).lean())?.status === 'pending');

  // --- Challenge 4 with Stripe: two payments for the last kilos at once ---
  const crops = (await call('/api/crops')).json.data as any[];
  const mangoCrop = crops.find((c) => c.name === 'Himsagar Mango');
  r = await call('/api/batches', { method: 'POST', token: op, body: {
    cropId: mangoCrop._id, title: 'Stripe race Himsagar, last ten kilos', description: 'A ten kilo batch used to test two Stripe payments at once.',
    image: 'https://example.com/m.jpg', district: 'Rajshahi', harvestDate: new Date(Date.now() + 5 * 86_400_000).toISOString(),
    totalKg: 10, pricePerKg: 100, minOrderKg: 1, deliveryCharge: 50 } });
  const raceId = r.json.data?._id as string;
  const [a, b] = await Promise.all([newOrder(raceId, 7), newOrder(raceId, 7, buyer2)]);
  pay(a.session); pay(b.session);
  const [ra, rb] = await Promise.all([call(`/api/payments/stripe/success/${a.tranId}`), call(`/api/payments/stripe/success/${b.tranId}`)]);
  const raceOrders = await Order.find({ tranId: { $in: [a.tranId, b.tranId] } }).lean();
  check('exactly one race order confirmed', raceOrders.filter((o) => o.status === 'confirmed').length === 1);
  check('the other is cancelled with refund pending', raceOrders.filter((o) => o.status === 'cancelled' && o.paymentStatus === 'refund_pending').length === 1);
  check('availableKg never below zero (3 left)', (await Batch.findById(raceId).lean())?.availableKg === 3);
  check('loser is told the batch sold out', [ra.location, rb.location].filter((l) => l.includes('soldOut=1')).length === 1);

  server.close();
  authServer.close();
  fakeStripe.close();
  const mongoose = (await import('mongoose')).default;
  await mongoose.disconnect();
  await mongo.stop();
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll Stripe checks passed');
  process.exit(failures ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
