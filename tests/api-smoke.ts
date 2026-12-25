/**
 * End-to-end smoke test against an in-memory MongoDB.
 * A local JWKS server stands in for BetterAuth so we can sign test JWTs.
 * Run: npm run test:smoke
 */
import { execFileSync } from 'node:child_process';
import http from 'node:http';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { MongoMemoryServer } from 'mongodb-memory-server';

const AUTH_PORT = 4999;
const API_PORT = 5098;
const AUTH_URL = `http://localhost:${AUTH_PORT}`;
let failures = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (!ok) failures += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};

async function main() {
  const mongo = await MongoMemoryServer.create();
  const env = { ...process.env, NODE_ENV: 'test', DATABASE_URL: mongo.getUri('krishihaat'), BETTER_AUTH_URL: AUTH_URL, CLIENT_URLS: 'http://localhost:3000', GEMINI_API_KEY: '' };
  Object.assign(process.env, env);

  // Fake BetterAuth JWKS endpoint.
  const { publicKey, privateKey } = await generateKeyPair('EdDSA', { crv: 'Ed25519' });
  const jwk = { ...(await exportJWK(publicKey)), kid: 'test', alg: 'EdDSA' };
  const authServer = http.createServer((_req, res) => res.end(JSON.stringify({ keys: [jwk] }))).listen(AUTH_PORT);
  const token = (email: string, role: string) =>
    new SignJWT({ email, role }).setProtectedHeader({ alg: 'EdDSA', kid: 'test' }).setSubject(email)
      .setIssuer(AUTH_URL).setAudience(AUTH_URL).setExpirationTime('1h').sign(privateKey);

  execFileSync(process.execPath, ['--import', 'tsx', 'src/scripts/seed.ts'], { env, stdio: 'inherit' });

  const { default: app } = await import('../src/app');
  const { connectDB } = await import('../src/app/lib/db');
  const { Batch } = await import('../src/app/modules/batch/batch.model');
  await connectDB();
  const server = app.listen(API_PORT);
  const api = async (path: string, opts: { method?: string; token?: string; body?: unknown } = {}) => {
    const res = await fetch(`http://localhost:${API_PORT}${path}`, {
      method: opts.method ?? 'GET',
      headers: { 'content-type': 'application/json', ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    return { status: res.status, json: (await res.json().catch(() => ({}))) as Record<string, any> };
  };

  const admin = await token('admin@krishihaat.com', 'admin');
  const op = await token('operator@krishihaat.com', 'operator');
  const opWaiting = await token('operator3@krishihaat.com', 'operator');
  const buyer = await token('user@krishihaat.com', 'user');

  // Public reads, search, filters, sort, pagination (challenges 1 and 3)
  let r = await api('/api/batches');
  check('GET /batches lists open batches', r.status === 200 && r.json.meta?.total === 12, `total=${r.json.meta?.total}`);
  r = await api('/api/batches?limit=5&page=3');
  check('pagination returns page 3 of 3', r.json.data?.length === 2 && r.json.meta?.totalPages === 3);
  r = await api('/api/batches?search=mango');
  check('search by title/crop', r.json.meta?.total === 2, `total=${r.json.meta?.total}`);
  r = await api('/api/batches?category=Rice%20%26%20Grain&district=Dinajpur&sort=price-asc');
  check('category + district + price sort', r.json.data?.[0]?.pricePerKg === 105 && r.json.meta?.total === 2);
  r = await api('/api/batches/latest');
  check('latest returns 6 with kilos left', r.json.data?.length === 6 && r.json.data.every((b: any) => b.availableKg > 0));
  r = await api('/api/crops?active=true');
  check('active crops', r.json.data?.length === 10);

  // Auth and roles (challenge 2)
  r = await api('/api/orders/my');
  check('no token → 401', r.status === 401);
  r = await api('/api/orders/my', { token: 'garbage' });
  check('bad token → 401', r.status === 401);
  r = await api('/api/orders/my', { token: op });
  check('operator on buyer route → 403', r.status === 403);
  r = await api('/api/admin/stats', { token: buyer });
  check('buyer on admin route → 403', r.status === 403);
  const crops = (await api('/api/crops')).json.data as any[];
  const mango = crops.find((c) => c.name === 'Himsagar Mango');
  const newBatch = {
    cropId: mango._id, title: 'Test Himsagar batch for smoke', description: 'A test batch created by the smoke test to check the rules.',
    image: 'https://example.com/a.jpg', district: 'Rajshahi', harvestDate: new Date(Date.now() + 10 * 86_400_000).toISOString(),
    totalKg: 10, pricePerKg: 100, minOrderKg: 1, deliveryCharge: 50,
  };
  r = await api('/api/batches', { method: 'POST', token: opWaiting, body: newBatch });
  check('unverified operator cannot create batch → 403', r.status === 403);
  r = await api('/api/batches', { method: 'POST', token: op, body: newBatch });
  check('verified operator creates batch', r.status === 201 && r.json.data?.availableKg === 10, r.json.message);
  const id = r.json.data?._id;

  // Batch status rules
  r = await api(`/api/batches/${id}/status`, { method: 'PATCH', token: op, body: { status: 'delivered' } });
  check('open → delivered refused', r.status === 400);

  // Order rules
  r = await api('/api/orders', { method: 'POST', token: buyer, body: { batchId: id, buyerPhone: '01712345678', deliveryAddress: 'House 7, Road 3, Mirpur', deliveryDistrict: 'Dhaka', quantityKg: 11 } });
  check('order above available kg → 400', r.status === 400, r.json.message);

  // Challenge 4: two payments race for the last kilos; only one may win.
  const race = await Promise.all([7, 7].map((kg) =>
    Batch.findOneAndUpdate({ _id: id, status: 'open', availableKg: { $gte: kg } }, { $inc: { availableKg: -kg } }, { new: true }),
  ));
  const after = await Batch.findById(id).lean();
  check('concurrent 7 kg + 7 kg on 10 kg: exactly one wins', race.filter(Boolean).length === 1 && after?.availableKg === 3);

  // totalKg cannot drop below sold kilos (7 sold)
  r = await api(`/api/batches/${id}`, { method: 'PATCH', token: op, body: { totalKg: 6 } });
  check('totalKg below sold kg refused', r.status === 400, r.json.message);
  r = await api(`/api/batches/${id}`, { method: 'PATCH', token: op, body: { totalKg: 12 } });
  check('totalKg raise keeps sold kg', r.status === 200 && r.json.data?.availableKg === 5);

  r = await api(`/api/batches/${id}/status`, { method: 'PATCH', token: op, body: { status: 'dispatched' } });
  check('open → dispatched', r.status === 200);

  // Profile phone: optional, and dashes are accepted
  r = await api('/api/users/me', { method: 'PATCH', token: admin, body: { name: 'Rafiq Islam', phone: '' } });
  check('profile saves with an empty phone', r.status === 200 && !r.json.data?.phone, r.json.message);
  r = await api('/api/users/me', { method: 'PATCH', token: admin, body: { phone: '01712-345678' } });
  check('dashed phone is saved without dashes', r.status === 200 && r.json.data?.phone === '01712345678', r.json.message);
  r = await api('/api/users/me', { method: 'PATCH', token: admin, body: { phone: '12345' } });
  check('invalid phone still refused', r.status === 400 && r.json.errors?.[0]?.path === 'phone');
  r = await api('/api/users/me', { method: 'PATCH', token: admin, body: { phone: '' } });
  check('empty phone clears the saved number', r.status === 200 && !r.json.data?.phone);

  // AI keywords are optional. Gemini has no key here, so a valid request stops at 503 instead of 400.
  r = await api('/api/ai/batch-description', { method: 'POST', token: op, body: { cropId: mango._id, district: 'Rajshahi', keywords: '' } });
  check('AI description accepts empty keywords', r.status === 503, `${r.status} ${r.json.message}`);

  // Stats from aggregation
  r = await api('/api/admin/stats', { token: admin });
  check('admin stats', r.status === 200 && r.json.data?.totalRevenue > 0 && r.json.data?.operatorsWaiting === 1, JSON.stringify(r.json.data).slice(0, 160));
  r = await api('/api/operator/stats', { token: op });
  check('operator stats', r.status === 200 && r.json.data?.totalRevenue > 0, JSON.stringify(r.json.data));
  r = await api('/api/buyer/stats', { token: buyer });
  check('buyer stats', r.status === 200 && r.json.data?.totalOrders > 0, JSON.stringify(r.json.data));
  r = await api('/api/orders/my', { token: buyer });
  check('buyer sees only own orders', r.status === 200 && r.json.data.every((o: any) => o.buyerEmail === 'user@krishihaat.com'));
  r = await api('/api/admin/users?role=operator', { token: admin });
  check('admin lists operators', r.status === 200 && r.json.data?.length === 3);

  server.close();
  authServer.close();
  const mongoose = (await import('mongoose')).default;
  await mongoose.disconnect();
  await mongo.stop();
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
  process.exit(failures ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
