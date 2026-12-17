# KrishiHaat · server

REST API for KrishiHaat, a farm-to-home harvest pre-order platform for Bangladesh. Verified farmer groups post upcoming harvests; buyers pre-order by the kilo and pay with SSLCommerz.

The Next.js frontend lives in the separate `krishihaat-client` repository.

> Status: Phase 2 (infrastructure). Models, routing, validation and the public batch and crop reads are in place. Auth, orders, payments, AI and stats land in Phase 3. Live URL and demo credentials are added before submission.

## Stack

Node.js 20+, Express 5, TypeScript, MongoDB with Mongoose 8, zod validation, helmet, CORS. Planned in Phase 3: BetterAuth (MongoDB adapter, Google login, JWT), SSLCommerz sandbox, Google Gemini.

## Getting started

```bash
npm install
cp .env.example .env   # fill in DATABASE_URL at least
npm run dev            # http://localhost:5000
```

Scripts: `dev` (tsx watch), `build` (tsc), `start`, `typecheck`.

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
| `POST /api/orders`, `GET /api/orders/my`, `GET /api/payments/my`, `POST /api/ai/assistant` | Buyer |
| `POST/PATCH /api/batches`, `PATCH /api/batches/:id/status`, `GET /api/batches/:id/orders`, `GET /api/batches/mine/list`, `GET /api/operator/stats`, `POST /api/ai/batch-description` | Operator (verified for create/edit) |
| `POST/PATCH/DELETE /api/crops`, `GET /api/admin/users`, `PATCH /api/admin/users/:id/verify`, `GET /api/admin/batches`, `GET /api/admin/payments`, `GET /api/admin/stats` | Admin |
| `POST /api/payments/success|fail|cancel/:tranId`, `POST /api/payments/ipn` | SSLCommerz callbacks |

Missing or invalid token: 401. Wrong role or unverified operator: 403.
