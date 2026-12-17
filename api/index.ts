import type { Request, Response } from 'express';
import app from '../src/app';
import { connectDB } from '../src/app/lib/db';

// Vercel serverless entry: reuse one MongoDB connection across invocations.
export default async function handler(req: Request, res: Response) {
  await connectDB();
  return app(req, res);
}
