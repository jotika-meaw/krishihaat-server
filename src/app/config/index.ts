import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ quiet: true });

const env = z
  .object({
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    PORT: z.coerce.number().default(5050),
    DATABASE_URL: z.string().optional(),
    CLIENT_URLS: z.string().default('http://localhost:3000'),
    SERVER_URL: z.string().default('http://localhost:5050'),
    // BetterAuth runs in the Next.js client; this is its base URL (issuer of the JWTs we verify).
    BETTER_AUTH_URL: z.string().default('http://localhost:3000'),
    SSLC_STORE_ID: z.string().optional(),
    SSLC_STORE_PASSWORD: z.string().optional(),
    // Optional override, used by tests to point at a fake gateway.
    SSLC_BASE_URL: z.string().url().optional(),
    SSLC_IS_LIVE: z
      .string()
      .default('false')
      .transform((v) => v === 'true'),
    // Which gateway new orders use. SSLCommerz is the default; Stripe is the fallback when its sandbox is down.
    PAYMENT_PROVIDER: z.enum(['sslcommerz', 'stripe']).default('sslcommerz'),
    STRIPE_SECRET_KEY: z.string().optional(),
    STRIPE_WEBHOOK_SECRET: z.string().optional(),
    // Optional override, used by tests to point the Stripe SDK at a fake server.
    STRIPE_API_BASE: z.string().url().optional(),
    GEMINI_API_KEY: z.string().optional(),
    GEMINI_MODEL: z.string().default('gemini-3.5-flash-lite'),
  })
  .parse(process.env);

export const config = {
  env: env.NODE_ENV,
  port: env.PORT,
  databaseUrl: env.DATABASE_URL,
  clientUrls: env.CLIENT_URLS.split(',').map((u) => u.trim()).filter(Boolean),
  serverUrl: env.SERVER_URL,
  betterAuth: { url: env.BETTER_AUTH_URL, jwksUrl: `${env.BETTER_AUTH_URL.replace(/\/$/, '')}/api/auth/jwks` },
  sslcommerz: { storeId: env.SSLC_STORE_ID, storePassword: env.SSLC_STORE_PASSWORD, isLive: env.SSLC_IS_LIVE, baseUrl: env.SSLC_BASE_URL },
  paymentProvider: env.PAYMENT_PROVIDER,
  stripe: { secretKey: env.STRIPE_SECRET_KEY, webhookSecret: env.STRIPE_WEBHOOK_SECRET, apiBase: env.STRIPE_API_BASE },
  gemini: { apiKey: env.GEMINI_API_KEY, model: env.GEMINI_MODEL },
} as const;
