import type { NextFunction, Request, RequestHandler, Response } from 'express';

/** Wraps an async handler so a rejected promise reaches the error middleware. */
export const catchAsync =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    fn(req, res, next).catch(next);
  };
