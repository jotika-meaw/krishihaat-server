/**
 * Payment and business-rule tests against an in-memory MongoDB and a fake SSLCommerz.
 * Covers: init, validated success, replay/IPN idempotency, tampered amounts, fail/cancel,
 * the last-kilo race (challenge 4), cancel cascade, order rules, ownership and role checks.
 * Run: npm run test:payments
 */
import { execFileSync } from 'node:child_process';
import http from 'node:http';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { MongoMemoryServer } from 'mongodb-memory-server';

const AUTH_PORT = 4997;
const GW_PORT = 4998;
const API_PORT = 5097;
const AUTH_URL = `http://localhost:${AUTH_PORT}`;
const CLIENT = 'http://localhost:3000';
let failures = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (!ok) failures += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};

// Fake SSLCommerz: remembers each tran_id's amount; val_id "VAL-<tran>" validates, "BAD-<tran>" returns a tampered amount.
const amounts = new Map<string, string>();
const gateway = http.createServer((req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${GW_PORT}`);
  if (req.method === 'POST' && url.pathname === '/gwprocess/v4/api.php') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const f = new URLSearchParams(body);
      amounts.set(f.get('tran_id') ?? '', f.get('total_amount') ?? '0');
      res.end(JSON.stringify({ status: 'SUCCESS', GatewayPageURL: `https://gateway.test/pay/${f.get('tran_id')}` }));
    });
    return;
  }
  if (url.pathname === '/validator/api/validationserverAPI.php') {
    const valId = url.searchParams.get('val_id') ?? '';
    const tran = valId.slice(4);
    const amount = valId.startsWith('BAD-') ? '1.00' : (amounts.get(tran) ?? '0');
    res.end(JSON.stringify({ status: 'VALID', tran_id: tran, amount, currency: 'BDT', card_type: 'bKash-bKash', val_id: valId }));
    return;
  }
  res.statusCode = 404;
  res.end();
});

async function main() {
  const mongo = await MongoMemoryServer.create();
  const env = {
    ...process.env, NODE_ENV: 'test', DATABASE_URL: mongo.getUri('krishihaat'), BETTER_AUTH_URL: AUTH_URL, CLIENT_URLS: CLIENT,
    SERVER_URL: `http://localhost:${API_PORT}`, PAYMENT_PROVIDER: 'sslcommerz', SSLC_STORE_ID: 'test', SSLC_STORE_PASSWORD: 'test', SSLC_BASE_URL: `http://localhost:${GW_PORT}`,
  };
  Object.assign(process.env, env);
  gateway.listen(GW_PORT);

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
  const { User } = await import('../src/app/modules/user/user.model');
  await connectDB();
  const server = app.listen(API_PORT);

  const call = async (path: string, o: { method?: string; token?: string; body?: unknown; form?: Record<string, string> } = {}) => {
    const res = await fetch(`http://localhost:${API_PORT}${path}`, {
      method: o.method ?? 'GET',
      redirect: 'manual',
      headers: {
        ...(o.form ? { 'content-type': 'application/x-www-form-urlencoded' } : { 'content-type': 'application/json' }),
        ...(o.token ? { authorization: `Bearer ${o.token}` } : {}),
      },
      body: o.form ? new URLSearchParams(o.form).toString() : o.body ? JSON.stringify(o.body) : undefined,
    });
    const text = await res.text();
    let json: Record<string, any> = {};
    try { json = JSON.parse(text); } catch { /* redirects have no JSON */ }
    return { status: res.status, json, location: res.headers.get('location') ?? '' };
  };

  const admin = await token('admin@krishihaat.com', 'admin');
  const op = await token('operator@krishihaat.com', 'operator');
  const op2 = await token('operator2@krishihaat.com', 'operator');
  const op3 = await token('operator3@krishihaat.com', 'operator');
  const buyer = await token('user@krishihaat.com', 'user');
  const buyer2 = await token('user2@krishihaat.com', 'user');
  const orderBody = (batchId: string, quantityKg: number) => ({ batchId, buyerPhone: '01712345678', deliveryAddress: 'House 7, Road 3, Mirpur 10', deliveryDistrict: 'Dhaka', quantityKg });

  // --- Happy path ---
  const himsagar = (await Batch.findOne({ title: /Himsagar Mango, early/ }).lean())!;
  let r = await call('/api/orders', { method: 'POST', token: buyer, body: orderBody(String(himsagar._id), 5) });
  check('create order returns gateway URL', r.status === 201 && r.json.data?.gatewayUrl?.includes(r.json.data?.tranId), r.json.message);
  const tran1 = r.json.data?.tranId as string;
  let order = await Order.findOne({ tranId: tran1 }).lean();
  check('order saved pending/unpaid with server total', order?.status === 'pending' && order?.paymentStatus === 'unpaid' && order?.totalAmount === 5 * 120 + 150);
  check('gateway received the server-side amount', amounts.get(tran1) === String(5 * 120 + 150), amounts.get(tran1));

  r = await call(`/api/payments/success/${tran1}`, { method: 'POST', form: { val_id: `VAL-${tran1}`, tran_id: tran1 } });
  order = await Order.findOne({ tranId: tran1 }).lean();
  let batch = await Batch.findById(himsagar._id).lean();
  check('valid payment redirects to client success', r.status === 303 && r.location === `${CLIENT}/payment/success?tranId=${tran1}`, r.location);
  check('order confirmed and paid', order?.status === 'confirmed' && order?.paymentStatus === 'paid');
  check('stock reduced by 5 kg', batch?.availableKg === himsagar.availableKg - 5, `${batch?.availableKg}`);
  check('VALID payment recorded', (await Payment.countDocuments({ tranId: tran1, status: 'VALID' })) === 1);

  // --- Idempotency: replayed success and IPN must not deduct again ---
  await call(`/api/payments/success/${tran1}`, { method: 'POST', form: { val_id: `VAL-${tran1}` } });
  await call('/api/payments/ipn', { method: 'POST', form: { status: 'VALID', tran_id: tran1, val_id: `VAL-${tran1}` } });
  batch = await Batch.findById(himsagar._id).lean();
  check('replayed success + IPN change nothing', batch?.availableKg === himsagar.availableKg - 5 && (await Payment.countDocuments({ tranId: tran1 })) === 1);

  // --- Tampered amount ---
  r = await call('/api/orders', { method: 'POST', token: buyer, body: orderBody(String(himsagar._id), 6) });
  const tran2 = r.json.data?.tranId as string;
  r = await call(`/api/payments/success/${tran2}`, { method: 'POST', form: { val_id: `BAD-${tran2}` } });
  order = await Order.findOne({ tranId: tran2 }).lean();
  batch = await Batch.findById(himsagar._id).lean();
  check('amount mismatch is rejected', r.location.startsWith(`${CLIENT}/payment/fail`) && order?.status === 'failed' && order?.paymentStatus === 'unpaid', r.location);
  check('rejected payment does not touch stock', batch?.availableKg === himsagar.availableKg - 5);

  // --- Fail and cancel callbacks ---
  r = await call('/api/orders', { method: 'POST', token: buyer, body: orderBody(String(himsagar._id), 5) });
  const tran3 = r.json.data?.tranId as string;
  r = await call(`/api/payments/fail/${tran3}`, { method: 'POST', form: { tran_id: tran3 } });
  check('fail callback marks order failed + FAILED record', r.location.startsWith(`${CLIENT}/payment/fail`) && (await Order.findOne({ tranId: tran3 }).lean())?.status === 'failed' && (await Payment.countDocuments({ tranId: tran3, status: 'FAILED' })) === 1);
  r = await call('/api/orders', { method: 'POST', token: buyer, body: orderBody(String(himsagar._id), 5) });
  const tran4 = r.json.data?.tranId as string;
  r = await call(`/api/payments/cancel/${tran4}`, { method: 'POST', form: { tran_id: tran4 } });
  check('cancel callback records CANCELLED', r.location.startsWith(`${CLIENT}/payment/cancel`) && (await Payment.countDocuments({ tranId: tran4, status: 'CANCELLED' })) === 1);

  // --- Challenge 4: two buyers pay for the last kilos at the same moment ---
  const crops = (await call('/api/crops')).json.data as any[];
  const mangoCrop = crops.find((c) => c.name === 'Himsagar Mango');
  r = await call('/api/batches', { method: 'POST', token: op, body: {
    cropId: mangoCrop._id, title: 'Race test Himsagar, last ten kilos', description: 'A ten kilo batch used to test two payments arriving at once.',
    image: 'https://example.com/m.jpg', district: 'Rajshahi', harvestDate: new Date(Date.now() + 5 * 86_400_000).toISOString(),
    totalKg: 10, pricePerKg: 100, minOrderKg: 1, deliveryCharge: 50 } });
  const raceId = r.json.data?._id as string;
  const [a, b] = await Promise.all([
    call('/api/orders', { method: 'POST', token: buyer, body: orderBody(raceId, 7) }),
    call('/api/orders', { method: 'POST', token: buyer2, body: orderBody(raceId, 7) }),
  ]);
  check('both buyers can start a 7 kg order on 10 kg', a.status === 201 && b.status === 201);
  const ta = a.json.data.tranId as string, tb = b.json.data.tranId as string;
  const [ra, rb] = await Promise.all([
    call(`/api/payments/success/${ta}`, { method: 'POST', form: { val_id: `VAL-${ta}` } }),
    call(`/api/payments/success/${tb}`, { method: 'POST', form: { val_id: `VAL-${tb}` } }),
  ]);
  const raceOrders = await Order.find({ tranId: { $in: [ta, tb] } }).lean();
  const raceBatch = await Batch.findById(raceId).lean();
  check('exactly one race order confirmed', raceOrders.filter((o) => o.status === 'confirmed').length === 1);
  check('the other is cancelled with refund pending', raceOrders.filter((o) => o.status === 'cancelled' && o.paymentStatus === 'refund_pending').length === 1);
  check('availableKg never below zero (3 left)', raceBatch?.availableKg === 3, `${raceBatch?.availableKg}`);
  check('loser is told the batch sold out', [ra.location, rb.location].filter((l) => l.includes('soldOut=1')).length === 1);
  check('both VALID payments kept for the refund', (await Payment.countDocuments({ tranId: { $in: [ta, tb] }, status: 'VALID' })) === 2);

  // --- Business rules ---
  r = await call('/api/orders', { method: 'POST', token: buyer, body: orderBody(raceId, 4) });
  check('cannot order more than available kg', r.status === 400, r.json.message);
  r = await call('/api/orders', { method: 'POST', token: buyer, body: { ...orderBody(raceId, 2), quantityKg: 1.5 } });
  check('fractional kg refused', r.status === 400);
  const dispatched = (await Batch.findOne({ status: 'dispatched' }).lean())!;
  r = await call('/api/orders', { method: 'POST', token: buyer, body: orderBody(String(dispatched._id), 5) });
  check('cannot order from a dispatched batch', r.status === 400, r.json.message);
  const minBatch = (await Batch.findOne({ title: /Chinigura/ }).lean())!;
  r = await call('/api/orders', { method: 'POST', token: buyer, body: orderBody(String(minBatch._id), 3) });
  check('below minimum order refused', r.status === 400, r.json.message);
  r = await call('/api/orders', { method: 'POST', token: buyer, body: { ...orderBody(String(himsagar._id), 5), totalAmount: 1 } });
  const cheap = await Order.findOne({ tranId: r.json.data?.tranId }).lean();
  check('client-sent totalAmount is ignored', cheap?.totalAmount === 750);

  // --- Ownership and roles ---
  r = await call(`/api/batches/${raceId}/orders`, { token: op2 });
  check("operator cannot read another operator's buyers", r.status === 403 || r.status === 404, String(r.status));
  r = await call(`/api/batches/${raceId}/status`, { method: 'PATCH', token: op2, body: { status: 'cancelled' } });
  check("operator cannot change another operator's batch", r.status === 403 || r.status === 404, String(r.status));
  const otherOrder = (await Order.findOne({ buyerEmail: 'user2@krishihaat.com' }).lean())!;
  r = await call(`/api/orders/${otherOrder._id}`, { token: buyer });
  check("buyer cannot read another buyer's order", r.status === 404 || r.status === 403, String(r.status));
  r = await call('/api/users/me', { method: 'PATCH', token: buyer, body: { name: 'Nusrat J', role: 'admin', email: 'evil@x.com', isVerified: true } });
  const me = await User.findOne({ email: 'user@krishihaat.com' }).lean();
  check('profile update cannot change role, email or verification', me?.role === 'user' && me?.name === 'Nusrat J' && !me?.isVerified, `${r.status} ${me?.role}`);
  r = await call('/api/orders', { method: 'POST', token: op, body: orderBody(raceId, 1) });
  check('operators cannot place orders', r.status === 403);

  // --- Delete and cancel rules ---
  r = await call(`/api/batches/${raceId}`, { method: 'DELETE', token: op });
  check('batch with confirmed orders cannot be deleted', r.status === 400, r.json.message);
  r = await call(`/api/batches/${raceId}/status`, { method: 'PATCH', token: op, body: { status: 'cancelled' } });
  const afterCancel = await Order.find({ batchId: raceId, paymentStatus: { $in: ['paid', 'refund_pending'] } }).lean();
  check('cancelling a batch makes paid orders refund pending', r.status === 200 && afterCancel.every((o) => o.status === 'cancelled' && o.paymentStatus === 'refund_pending'));
  r = await call(`/api/batches/${raceId}/status`, { method: 'PATCH', token: op, body: { status: 'dispatched' } });
  check('cancelled is final', r.status === 400);
  r = await call(`/api/crops/${mangoCrop._id}`, { method: 'DELETE', token: admin });
  check('crop used by batches cannot be deleted', r.status === 400, r.json.message);
  const fresh = await call('/api/crops', { method: 'POST', token: admin, body: { name: 'Test Pumpkin', category: 'Vegetable', image: 'https://example.com/p.jpg', season: 'All year', description: 'A crop created only to test deleting.' } });
  r = await call(`/api/crops/${fresh.json.data?._id}`, { method: 'DELETE', token: admin });
  check('unused crop can be deleted', fresh.status === 201 && r.status === 200);

  // --- Verification gate ---
  const newBatch = { cropId: mangoCrop._id, title: 'Lychee test from a new group', description: 'Created after the admin verified this farmer group.', image: 'https://example.com/l.jpg', district: 'Dinajpur', harvestDate: new Date(Date.now() + 9 * 86_400_000).toISOString(), totalKg: 50, pricePerKg: 300, minOrderKg: 2, deliveryCharge: 100 };
  r = await call('/api/batches', { method: 'POST', token: op3, body: newBatch });
  check('unverified operator blocked', r.status === 403);
  const waiting = await User.findOne({ email: 'operator3@krishihaat.com' }).lean();
  await call(`/api/admin/users/${waiting!._id}/verify`, { method: 'PATCH', token: admin, body: { isVerified: true } });
  r = await call('/api/batches', { method: 'POST', token: op3, body: newBatch });
  check('verified by admin, can now create a batch', r.status === 201, r.json.message);
  const ownId = r.json.data?._id;
  await call(`/api/admin/users/${waiting!._id}/verify`, { method: 'PATCH', token: admin, body: { isVerified: false } });
  r = await call(`/api/batches/${ownId}/status`, { method: 'PATCH', token: op3, body: { status: 'cancelled' } });
  check('unverified again: cannot change own batch status', r.status === 403, r.json.message);
  r = await call(`/api/batches/${ownId}`, { method: 'DELETE', token: op3 });
  check('unverified again: cannot delete own batch', r.status === 403, r.json.message);

  server.close();
  authServer.close();
  gateway.close();
  const mongoose = (await import('mongoose')).default;
  await mongoose.disconnect();
  await mongo.stop();
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll payment and rule checks passed');
  process.exit(failures ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
