import 'express';

declare global {
  namespace Express {
    interface Request {
      /** Set by verifyToken from the JWT. */
      user?: { id: string; email: string; role: string };
    }
  }
}
