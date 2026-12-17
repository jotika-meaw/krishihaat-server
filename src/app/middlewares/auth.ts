import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { config } from '../config';
import { User } from '../modules/user/user.model';
import { AppError } from '../utils/AppError';
import type { Role } from '../utils/constants';

// BetterAuth (in the Next.js app) signs JWTs; we verify them with its public JWKS, cached by jose.
const jwks = createRemoteJWKSet(new URL(config.betterAuth.jwksUrl));

/** 401 unless `Authorization: Bearer <jwt>` is a valid BetterAuth JWT. Sets req.user from the token. */
export const verifyToken: RequestHandler = async (req, _res, next) => {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : undefined;
  if (!token) return next(new AppError(401, 'Unauthorized: no token'));
  try {
    const { payload } = await jwtVerify(token, jwks, { issuer: config.betterAuth.url, audience: config.betterAuth.url });
    const email = typeof payload.email === 'string' ? payload.email.toLowerCase() : undefined;
    if (!payload.sub || !email) return next(new AppError(401, 'Unauthorized: token has no user'));
    req.user = { id: payload.sub, email, role: String(payload.role ?? 'user') };
    next();
  } catch {
    next(new AppError(401, 'Unauthorized: invalid or expired token'));
  }
};

/** Role checks read the user fresh from the database by the token's email, never from the request body. */
const requireRole =
  (role: Role, mustBeVerified = false): RequestHandler =>
  async (req: Request, _res: Response, next: NextFunction) => {
    try {
      if (!req.user) return next(new AppError(401, 'Unauthorized'));
      const user = await User.findOne({ email: req.user.email }).select('role isVerified name farmName').lean();
      if (!user) return next(new AppError(401, 'Unauthorized: account not found'));
      if (user.role !== role) return next(new AppError(403, `Forbidden: ${role}s only`));
      if (mustBeVerified && !user.isVerified) {
        return next(new AppError(403, 'Forbidden: your account is waiting for admin verification'));
      }
      req.user.role = user.role;
      next();
    } catch (err) {
      next(err);
    }
  };

export const verifyUser = requireRole('user');
export const verifyOperator = requireRole('operator');
/** Operators with isVerified: true (creating or changing a batch). */
export const verifyVerifiedOperator = requireRole('operator', true);
export const verifyAdmin = requireRole('admin');
