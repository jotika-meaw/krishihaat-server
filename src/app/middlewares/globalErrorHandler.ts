import type { ErrorRequestHandler } from 'express';
import mongoose from 'mongoose';
import { ZodError } from 'zod';
import { config } from '../config';
import { AppError } from '../utils/AppError';

type Issue = { path: string; message: string };

export const globalErrorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  let statusCode = 500;
  let message = 'Something went wrong';
  let errors: Issue[] | undefined;
  let isKnownError = false;

  if (err instanceof AppError) {
    isKnownError = true;
    statusCode = err.statusCode;
    message = err.message;
  } else if (err instanceof ZodError) {
    isKnownError = true;
    statusCode = 400;
    message = 'Validation failed';
    errors = err.issues.map((i) => ({ path: i.path.slice(1).join('.') || i.path.join('.'), message: i.message }));
  } else if (err instanceof mongoose.Error.ValidationError) {
    isKnownError = true;
    statusCode = 400;
    message = 'Validation failed';
    errors = Object.values(err.errors).map((e) => ({ path: e.path, message: e.message }));
  } else if (err instanceof mongoose.Error.CastError) {
    isKnownError = true;
    statusCode = 400;
    message = `Invalid ${err.path}: ${String(err.value)}`;
  } else if (typeof err === 'object' && err !== null && (err as { code?: number }).code === 11000) {
    isKnownError = true;
    statusCode = 409;
    const keys = Object.keys((err as { keyValue?: object }).keyValue ?? {});
    message = `${keys.join(', ') || 'Value'} already exists`;
  } else if (err instanceof Error) {
    message = err.message;
  }

  if (!isKnownError && config.env === 'production') {
    message = 'Something went wrong. Please try again.';
    console.error(err);
  }

  res.status(statusCode).json({
    success: false,
    message,
    errors,
    stack: config.env === 'production' ? undefined : (err as Error)?.stack,
  });
};
