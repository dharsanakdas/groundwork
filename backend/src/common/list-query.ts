import type { FilterQuery, Model, PopulateOptions } from 'mongoose';
import { z } from 'zod';

export const listQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().trim().max(80).optional(),
  sort: z.string().max(40).optional(),
});

export type ListQuery = z.infer<typeof listQuery>;

/**
 * "-createdAt" -> { createdAt: -1, _id: -1 }. Only whitelisted fields are accepted so a client
 * can't force a sort on an unindexed field. _id is added as a tie-breaker so pages stay stable.
 */
export function sortSpec(sort: string | undefined, allowed: readonly string[], fallback: string) {
  const requested = sort && allowed.includes(sort.replace(/^-/, '')) ? sort : fallback;
  const field = requested.replace(/^-/, '');
  const dir: 1 | -1 = requested.startsWith('-') ? -1 : 1;
  const spec: Record<string, 1 | -1> = { [field]: dir };
  if (field !== '_id') spec._id = dir;
  return spec;
}

export function searchRegex(q?: string) {
  if (!q) return undefined;
  return new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
}

export interface Page<T> {
  data: T[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export async function findPage(
  model: Model<any>,
  filter: FilterQuery<any>,
  opts: {
    page: number;
    limit: number;
    sort: Record<string, 1 | -1>;
    populate?: PopulateOptions[];
    select?: string;
  },
): Promise<Page<any>> {
  const query = model
    .find(filter)
    .sort(opts.sort)
    .skip((opts.page - 1) * opts.limit)
    .limit(opts.limit);
  if (opts.select) query.select(opts.select);
  for (const p of opts.populate ?? []) query.populate(p);

  const [data, total] = await Promise.all([query.lean(), model.countDocuments(filter)]);
  return {
    data: data as any[],
    page: opts.page,
    limit: opts.limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / opts.limit)),
  };
}
