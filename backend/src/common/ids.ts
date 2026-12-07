import { Types } from 'mongoose';
import { z } from 'zod';

export const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');

export const isObjectId = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-f\d]{24}$/i.test(value);

/** Aggregation pipelines don't cast strings, so anything going into $match needs this. */
export const oid = (id: string | Types.ObjectId) => new Types.ObjectId(String(id));

export const sameId = (a: unknown, b: unknown) => a != null && b != null && String(a) === String(b);
