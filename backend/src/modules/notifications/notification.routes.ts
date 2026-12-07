import { Router } from 'express';
import { z } from 'zod';
import { actorOf } from '../../auth/middleware';
import { notFound } from '../../common/http-error';
import { objectId } from '../../common/ids';
import { Notification } from './notification.model';

const router = Router();

const query = z.object({
  unread: z.enum(['true', 'false']).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  before: z.string().datetime().optional(),
});

router.get('/', async (req, res) => {
  const actor = actorOf(req);
  const q = query.parse(req.query);
  const filter: Record<string, unknown> = { userId: actor.id, orgId: actor.orgId };
  if (q.unread === 'true') filter.readAt = null;
  // cursor pagination: notifications are an endless feed, so offsets would drift
  if (q.before) filter.createdAt = { $lt: new Date(q.before) };

  const [data, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).limit(q.limit).lean(),
    Notification.countDocuments({ userId: actor.id, orgId: actor.orgId, readAt: null }),
  ]);
  res.json({ data, unreadCount });
});

router.post('/read-all', async (req, res) => {
  const actor = actorOf(req);
  await Notification.updateMany({ userId: actor.id, orgId: actor.orgId, readAt: null }, { readAt: new Date() });
  res.json({ ok: true });
});

router.post('/:id/read', async (req, res) => {
  const actor = actorOf(req);
  const id = objectId.parse(req.params.id);
  const updated = await Notification.findOneAndUpdate(
    { _id: id, userId: actor.id },
    { readAt: new Date() },
    { new: true },
  ).lean();
  if (!updated) throw notFound('Notification not found');
  res.json(updated);
});

export default router;
