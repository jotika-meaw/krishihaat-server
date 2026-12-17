# KrishiHaat · server

REST API for KrishiHaat, a farm-to-home harvest pre-order platform for Bangladesh. Verified farmer groups post upcoming harvests; buyers pre-order by the kilo and pay with SSLCommerz.

The Next.js frontend lives in the separate `krishihaat-client` repository.

> Status: Phase 3 (backend) complete locally. Live URL is added after deployment.

## Stack

Node.js 20+, Express 5, TypeScript, MongoDB with Mongoose 8, zod validation, helmet, CORS, jose (JWT verification), SSLCommerz sandbox, Google Gemini (`@google/genai`).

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

No Atlas yet? `npm run dev:db` starts a seeded in-memory MongoDB on port 27999.

Scripts: `dev` (tsx watch), `build` (tsc), `start`, `typecheck`, `seed` (demo data; wipes the app collections), `test:smoke` (end-to-end checks on an in-memory MongoDB).

## Environment variables

See `.env.example`. Secrets (MongoDB, BetterAuth, JWT, Google, SSLCommerz, Gemini) live only here, never in the client.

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
| `POST/PATCH /api/batches`, `PATCH /api/batches/:id/status`, `GET /api/batches/:id/orders`, `GET /api/batches/mine/list`, `GET /api/operator/stats`, `POST /api/ai/batch-description` | Operator (verified for create/edit) |
| `POST/PATCH/DELETE /api/crops`, `GET /api/admin/users`, `PATCH /api/admin/users/:id/verify`, `GET /api/admin/batches`, `GET /api/admin/payments`, `GET /api/admin/stats` | Admin |
| `POST /api/payments/success|fail|cancel/:tranId`, `POST /api/payments/ipn` | SSLCommerz callbacks |

Missing or invalid token: 401. Wrong role or unverified operator: 403.
