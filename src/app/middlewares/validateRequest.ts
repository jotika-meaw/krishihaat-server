import type { NextFunction, Request, Response } from 'express';
import type { ZodType } from 'zod';

/**
 * Validates `{ body, query, params }` against a zod schema and replaces them
 * with the parsed values. Errors go to the global error handler (400).
 */
export const validateRequest =
  (schema: ZodType) =>
  async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = (await schema.parseAsync({
        body: req.body,
        query: req.query,
        params: req.params,
      })) as { body?: unknown; query?: unknown; params?: unknown };
      if (parsed.body !== undefined) req.body = parsed.body;
      // Express 5 exposes query through a getter, so redefine it instead of assigning.
      if (parsed.query !== undefined) Object.defineProperty(req, 'query', { value: parsed.query, writable: true });
      if (parsed.params !== undefined) req.params = parsed.params as Request['params'];
      next();
    } catch (err) {
      next(err);
    }
  };
