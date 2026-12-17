import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ quiet: true });

const env = z
  .object({
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    PORT: z.coerce.number().default(5000),
    DATABASE_URL: z.string().optional(),
    CLIENT_URLS: z.string().default('http://localhost:3000'),
    SERVER_URL: z.string().default('http://localhost:5000'),
    BETTER_AUTH_SECRET: z.string().optional(),
    BETTER_AUTH_URL: z.string().default('http://localhost:5000'),
    GOOGLE_CLIENT_ID: z.string().optional(),
    GOOGLE_CLIENT_SECRET: z.string().optional(),
    JWT_SECRET: z.string().optional(),
    SSLC_STORE_ID: z.string().optional(),
    SSLC_STORE_PASSWORD: z.string().optional(),
    SSLC_IS_LIVE: z
      .string()
      .default('false')
      .transform((v) => v === 'true'),
    GEMINI_API_KEY: z.string().optional(),
    GEMINI_MODEL: z.string().default('gemini-2.5-flash'),
  })
  .parse(process.env);

export const config = {
  env: env.NODE_ENV,
  port: env.PORT,
  databaseUrl: env.DATABASE_URL,
  clientUrls: env.CLIENT_URLS.split(',').map((u) => u.trim()).filter(Boolean),
  serverUrl: env.SERVER_URL,
  betterAuth: { secret: env.BETTER_AUTH_SECRET, url: env.BETTER_AUTH_URL },
  google: { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET },
  jwtSecret: env.JWT_SECRET,
  sslcommerz: { storeId: env.SSLC_STORE_ID, storePassword: env.SSLC_STORE_PASSWORD, isLive: env.SSLC_IS_LIVE },
  gemini: { apiKey: env.GEMINI_API_KEY, model: env.GEMINI_MODEL },
} as const;
