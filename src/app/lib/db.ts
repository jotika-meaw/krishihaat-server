import mongoose from 'mongoose';
import { config } from '../config';

let connecting: Promise<typeof mongoose> | null = null;

/** Connects once and reuses the connection (important on serverless). */
export async function connectDB(): Promise<typeof mongoose> {
  if (mongoose.connection.readyState === 1) return mongoose;
  if (!config.databaseUrl) throw new Error('DATABASE_URL is not set. Copy .env.example to .env and fill it in.');
  mongoose.set('strictQuery', true);
  connecting ??= mongoose.connect(config.databaseUrl, { serverSelectionTimeoutMS: 10_000 }).catch((err) => {
    connecting = null;
    throw err;
  });
  return connecting;
}

export const isDbConnected = () => mongoose.connection.readyState === 1;
