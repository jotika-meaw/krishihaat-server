import type { RequestHandler } from 'express';
import { AppError } from '../utils/AppError';

const pending: RequestHandler = (_req, _res, next) => next(new AppError(501, 'Auth is implemented in Phase 3'));

/** Reads `Authorization: Bearer <jwt>`, verifies it and sets req.user. 401 if missing or invalid. */
export const verifyToken: RequestHandler = pending;
/** Role 'user' (buyer) only, looked up by req.user.email. 403 otherwise. */
export const verifyUser: RequestHandler = pending;
/** Role 'operator' only. 403 otherwise. */
export const verifyOperator: RequestHandler = pending;
/** Role 'operator' with isVerified: true. 403 otherwise (needed to create or change a batch). */
export const verifyVerifiedOperator: RequestHandler = pending;
/** Role 'admin' only. 403 otherwise. */
export const verifyAdmin: RequestHandler = pending;
