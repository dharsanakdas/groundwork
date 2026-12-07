import type { ErrorRequestHandler, RequestHandler } from 'express';
import mongoose from 'mongoose';
import multer from 'multer';
import { ZodError } from 'zod';
import { HttpError } from './http-error';

export const notFoundHandler: RequestHandler = (req, res) => {
  res.status(404).json({ error: { message: `No route for ${req.method} ${req.path}` } });
};

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: { message: err.message, details: err.details } });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        message: 'Some fields are invalid',
        details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      },
    });
    return;
  }

  if (err instanceof multer.MulterError) {
    const message = err.code === 'LIMIT_FILE_SIZE' ? 'File is too large' : err.message;
    res.status(400).json({ error: { message } });
    return;
  }

  if (err instanceof mongoose.Error.CastError) {
    res.status(400).json({ error: { message: `Invalid value for ${err.path}` } });
    return;
  }

  if (err instanceof mongoose.Error.ValidationError) {
    res.status(400).json({ error: { message: err.message } });
    return;
  }

  if (err?.code === 11000) {
    const field = Object.keys(err.keyPattern ?? {}).filter((k) => k !== 'orgId')[0] ?? 'value';
    res.status(409).json({ error: { message: `That ${field} is already in use` } });
    return;
  }

  // body-parser errors (malformed JSON, body too large) carry their own 4xx status
  if (typeof err?.status === 'number' && err.status >= 400 && err.status < 500) {
    res.status(err.status).json({ error: { message: err.expose ? err.message : 'Bad request' } });
    return;
  }

  console.error(err);
  res.status(500).json({ error: { message: 'Something went wrong on our side' } });
};
