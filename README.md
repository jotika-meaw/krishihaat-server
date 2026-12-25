# KrishiHaat · server

REST API for KrishiHaat, a farm-to-home harvest pre-order platform for Bangladesh. Verified farmer groups post upcoming harvests; buyers pre-order by the kilo and pay with SSLCommerz.

| | Link |
| --- | --- |
| Live API | https://krishihaat-server-jade.vercel.app |
| Live site | https://krishihaat-client-chi.vercel.app |
| Server repository (this one) | https://github.com/jotika-meaw/krishihaat-server |
| Client repository | https://github.com/jotika-meaw/krishihaat-client |

The Next.js frontend lives in the separate [krishihaat-client](https://github.com/jotika-meaw/krishihaat-client) repository.

## Stack

Node.js 20+, Express 5, TypeScript, MongoDB with Mongoose 8, zod validation, helmet, CORS, jose (JWT verification), SSLCommerz sandbox, Stripe (fallback gateway), Google Gemini (`@google/genai`).

**Auth:** BetterAuth runs in the Next.js client (MongoDB adapter, email/password and Google, `role`/`phone`/`district`/`address`/`farmName`/`isVerified` as additional fields). Its JWT plugin issues short-lived tokens; this API verifies them against `<BETTER_AUTH_URL>/api/auth/jwks` in `verifyToken`, then `verifyUser`, `verifyOperator` and `verifyAdmin` check the role from the database (401 for no or bad token, 403 for the wrong role or an unverified operator).

## Key features

- Server-side search, category and district filters, sorting and pagination (9 per page) for harvest batches.
- Batch status rules (open → dispatched → delivered, open → cancelled) that cascade to orders; cancelling marks paid orders refund pending.
- Pre-orders with the total computed on the server and a unique tranId; SSLCommerz payment validated with the Validation API.
- No overselling: stock is reduced with one atomic conditional `findOneAndUpdate` after a valid payment; a payment that loses the race is cancelled with `refund_pending`.
- Admin, operator and buyer dashboards built from MongoDB aggregation pipelines.
- **AI (Gemini, server only):** a Harvest Assistant for buyers that answers with real open batches from the database (`POST /api/ai/assistant`), and a batch description writer for operators (`POST /api/ai/batch-description`).

## Demo accounts (created by `npm run seed`)

| Role | Email | Password |
| --- | --- | --- |
| Admin | admin@krishihaat.com | Admin@123 |
| Operator (verified) | operator@krishihaat.com | Operator@123 |
| Operator (verified) | operator2@krishihaat.com | Operator@123 |
| Operator (waiting for verification) | operator3@krishihaat.com | Operator@123 |
| Buyer | user@krishihaat.com | User@1234 |
| Buyer | user2@krishihaat.com | User@1234 |

## Getting started

```bash
npm install
cp .env.example .env   # fill in DATABASE_URL at least
npm run dev            # http://localhost:5050
```

No Atlas yet? `npm run dev:db` starts a seeded in-memory MongoDB on port 27999 (see "Local development database" under Tests). Then start the API with `DATABASE_URL=mongodb://127.0.0.1:27999/krishihaat npm run dev`. Data is lost when `dev:db` stops.

Scripts: `dev` (tsx watch), `build` (tsc), `start`, `typecheck`, `seed` (demo data; wipes the app collections), `dev:db` (seeded in-memory MongoDB on port 27999), `test:smoke` and `test:payments` (end-to-end checks on an in-memory MongoDB, see Tests), `test` (runs both test suites).

## Environment variables

See `.env.example`. Secrets (MongoDB, BetterAuth, JWT, Google, SSLCommerz, Gemini) live only here, never in the client.

### Payment gateway: SSLCommerz or Stripe

`PAYMENT_PROVIDER` picks the gateway for new orders: `sslcommerz` (default, as the brief asks) or `stripe` (a fallback for when the SSLCommerz sandbox is down). Both share the same order rules, the same VALID / FAILED / CANCELLED payment records and the same atomic stock update (`settleOrder` in `payment.service.ts`); each order remembers its gateway, and each gateway's callbacks only act on its own orders.

With Stripe, the buyer goes to Stripe Checkout (`src/app/lib/stripe.ts`). On return, `GET /api/payments/stripe/success/:tranId` looks up the Checkout Session saved on the order with the Stripe API and checks it is complete, paid, BDT, the right amount and the right tranId before confirming (the Stripe equivalent of the SSLCommerz Validation API). `GET /api/payments/stripe/cancel/:tranId` records CANCELLED and expires the session. `POST /api/payments/stripe/webhook` (signed with `STRIPE_WEBHOOK_SECRET`; listen for `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.expired`, `checkout.session.async_payment_failed`) is the backup, like the SSLCommerz IPN. Unpaid sessions expire after 30 minutes. Test card: `4242 4242 4242 4242`, any future date, any CVC.

`SSLC_BASE_URL` and `STRIPE_API_BASE` are optional overrides for the gateway base URLs. They are used by the tests only, to point the payment code at fake gateways on localhost; leave them unset in development and production.

## Packages used

From `package.json` dependencies:

| Package | Purpose |
| --- | --- |
| `@google/genai` | Google Gemini client for the AI assistant and batch description writer |
| `cookie-parser` | Parses cookies on incoming requests |
| `cors` | Cross-origin requests from the allowed client origins |
| `dotenv` | Loads environment variables from `.env` |
| `express` | HTTP server and routing framework |
| `helmet` | Security headers |
| `jose` | Verifies BetterAuth JWTs against the JWKS endpoint; the tests also use it to sign test tokens |
| `mongoose` | MongoDB models, queries and aggregation pipelines |
| `morgan` | HTTP request logging |
| `stripe` | Stripe Checkout Sessions and webhook signature checks (fallback gateway) |
| `zod` | Request validation and typed environment config |

Notable devDependencies:

| Package | Purpose |
| --- | --- |
| `@types/cookie-parser`, `@types/cors`, `@types/express`, `@types/morgan`, `@types/node` | TypeScript types for the packages above |
| `better-auth` | `hashPassword` from `better-auth/crypto`, used by the seed script to create demo accounts |
| `mongodb-memory-server` | In-memory MongoDB for `npm run dev:db` and for the tests |
| `tsx` | Runs TypeScript directly (`dev`, `seed`, tests) |
| `typescript` | Type checking (`typecheck`) and compilation (`build`) |

## Tests

All three suites run against an in-memory MongoDB (`mongodb-memory-server`) with seeded demo data and a fake JWKS server that signs test JWTs, so no Atlas, client or real SSLCommerz or Stripe account is needed.

- `npm run test:smoke` — 28 checks in `tests/api-smoke.ts`. Covers public batch reads with search, category/district filters, sorting and pagination (9 per page, page 3 of 3), latest batches and active crops; auth rules (no token and bad token → 401, wrong role → 403, unverified operator cannot create a batch); batch create and the open → dispatched status rule (open → delivered refused); order rules (more kg than available → 400); the atomic stock deduction under a concurrent 7 kg + 7 kg race on 10 kg; the guard that `totalKg` cannot drop below the kg already sold; and per-role aggregation stats (admin, operator, buyer), buyer-sees-only-own-orders, the admin user list; optional and dashed profile phone numbers; and optional AI keywords.
- `npm run test:payments` — 37 checks in `tests/payment-flow.ts`. Runs a fake SSLCommerz gateway (reached through `SSLC_BASE_URL`, tests only) and covers order creation with the server-side total and gateway URL; a validated success (redirect to the client success page, order confirmed/paid, stock reduced, VALID payment recorded); replayed success and IPN idempotency; a tampered amount rejected without touching stock; fail and cancel callbacks; the last-kilo race (exactly one of two simultaneous payments confirmed, the other cancelled with `refund_pending`, `availableKg` never below 0, the loser redirected with `soldOut=1`, both VALID payments kept for the refund); order rules (more than available, fractional kg, dispatched batch, below minimum order, client-sent `totalAmount` ignored); ownership and role checks (another operator's buyers and batch, another buyer's order, profile updates cannot change role/email/verification, operators cannot order); delete and cancel rules (batch with confirmed orders cannot be deleted, cancelling makes paid orders refund pending, cancelled is final, a crop used by batches cannot be deleted but an unused one can); and the verification gate (unverified operator blocked, able to create a batch after the admin verifies them, and unable to change or delete it once unverified).

- `npm run test:stripe` — 24 checks in `tests/stripe-flow.ts`. Runs a fake Stripe API (reached through `STRIPE_API_BASE`, tests only) with `PAYMENT_PROVIDER=stripe` and covers Checkout Session creation (server total in poisha, BDT, success/cancel URLs on this server); a verified success (order confirmed/paid, stock reduced, VALID payment with the PaymentIntent id and card brand); replayed success and webhook idempotency; unpaid, tampered-amount and wrong-order sessions rejected without touching stock; cancel (CANCELLED record, session expired) and cancel after paying (settled instead); signed webhooks (bad signature refused, completed confirms, expired fails with a FAILED record); the SSLCommerz cancel URL not touching a Stripe order; and the last-kilo race.

### Local development database

`npm run dev:db` (`src/scripts/dev-db.ts`) starts a seeded in-memory MongoDB on port 27999 and stays running until stopped with Ctrl+C; data is lost when it stops. Start the API against it with `DATABASE_URL=mongodb://127.0.0.1:27999/krishihaat`, and point the client's `DATABASE_URL` at the same URI so BetterAuth uses the same seeded database.

## Deploying to Vercel

Short checklist; the serverless entry is `api/index.ts`.

- Deploy this repository as a Vercel project (`https://krishihaat-server-jade.vercel.app`).
- Set every variable from `.env.example` in the Vercel project: `NODE_ENV=production`, `DATABASE_URL` (Atlas, database `krishihaat`), `PAYMENT_PROVIDER`, `SSLC_STORE_ID`, `SSLC_STORE_PASSWORD`, `SSLC_IS_LIVE` (or, with `PAYMENT_PROVIDER=stripe`, `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`), `GEMINI_API_KEY`, `GEMINI_MODEL`.
- `CLIENT_URLS`: comma-separated allowed browser origins, including the production client `https://krishihaat-client-chi.vercel.app` (keep `http://localhost:3000` only if local testing against production is needed).
- `SERVER_URL=https://krishihaat-server-jade.vercel.app`: this API's public URL; the SSLCommerz success, fail and cancel callbacks are built from it, so it must not point at localhost.
- `BETTER_AUTH_URL=https://krishihaat-client-chi.vercel.app`: the deployed client is where BetterAuth runs and issues the JWTs this API verifies via `<BETTER_AUTH_URL>/api/auth/jwks`; also add the production client domain to the client's `BETTER_AUTH_TRUSTED_ORIGINS`.
- With Stripe, add a webhook endpoint `https://krishihaat-server-jade.vercel.app/api/payments/stripe/webhook` in the Stripe Dashboard (test mode) for the four `checkout.session.*` events above and put its signing secret in `STRIPE_WEBHOOK_SECRET`.
- Do not set `SSLC_BASE_URL` or `STRIPE_API_BASE` in production; they are tests-only overrides.
- Set `CLIENT_URLS` to the deployed client before seeding production, because seed batch images are served by the client from `/images`, then run `npm run seed` once against the production `DATABASE_URL`.

## Architecture

Feature modules, each with its own route, controller, service, model, interface and zod validation:

```
src/
  app.ts                 Express app (security, CORS, parsers, routes, errors)
  server.ts              local entry
  app/
    config/              typed env config
    lib/db.ts            cached MongoDB connection (serverless-safe)
    middlewares/         auth guards, validateRequest, notFound, globalErrorHandler
    modules/
      user/ crop/ batch/ order/ payment/ ai/ stats/
    routes/index.ts      mounts every module under /api
    utils/               AppError, catchAsync, sendResponse, constants (64 districts)
api/index.ts             Vercel serverless entry
```

## API

| Endpoint | Access |
| --- | --- |
| `GET /api/batches` (search, category, district, sort, page, limit), `GET /api/batches/latest`, `GET /api/batches/:id`, `GET /api/crops`, `GET /api/crops/:id` | Public |
| `POST /api/orders`, `GET /api/orders/my`, `GET /api/orders/by-tran/:tranId`, `GET /api/payments/my`, `GET /api/buyer/stats`, `POST /api/ai/assistant` | Buyer |
| `POST/PATCH /api/batches`, `PATCH /api/batches/:id/status`, `GET /api/batches/:id/orders`, `GET /api/batches/mine/list`, `GET /api/operator/stats`, `POST /api/ai/batch-description` | Operator (verified to create, edit, delete or change status) |
| `POST/PATCH/DELETE /api/crops`, `GET /api/admin/users`, `PATCH /api/admin/users/:id/verify`, `GET /api/admin/batches`, `GET /api/admin/payments`, `GET /api/admin/stats` | Admin |
| `POST /api/payments/success|fail|cancel/:tranId`, `POST /api/payments/ipn` | SSLCommerz callbacks |
| `GET /api/payments/stripe/success|cancel/:tranId`, `POST /api/payments/stripe/webhook` | Stripe Checkout redirects and signed webhook |

Missing or invalid token: 401. Wrong role or unverified operator: 403.
