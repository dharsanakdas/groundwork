import type { RequestHandler } from 'express';
import type { ZodTypeAny } from 'zod';

/** Replaces req.body with the parsed (and stripped) value. ZodErrors end up in the error handler. */
export const validate =
  (schema: ZodTypeAny): RequestHandler =>
  (req, _res, next) => {
    req.body = schema.parse(req.body);
    next();
  };
