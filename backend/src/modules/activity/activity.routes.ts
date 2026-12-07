import { Router } from 'express';
import { z } from 'zod';
import { scopeToProjects } from '../../auth/access';
import { allow, actorOf } from '../../auth/middleware';
import { objectId } from '../../common/ids';
import { findPage, listQuery } from '../../common/list-query';
import { Activity } from './activity.model';

const router = Router();

const query = listQuery.extend({
  projectId: objectId.optional(),
  resourceType: z.string().max(40).optional(),
  actorId: objectId.optional(),
});

router.get('/', allow('activity:read'), async (req, res) => {
  const actor = actorOf(req);
  const q = query.parse(req.query);
  const base: Record<string, unknown> = {};
  if (q.resourceType) base.resourceType = q.resourceType;
  if (q.actorId) base.actorId = q.actorId;

  // for non-admins this becomes projectId: { $in: [...] }, which also hides org-wide entries
  const filter = await scopeToProjects(actor, base, q.projectId);
  res.json(await findPage(Activity, filter, { page: q.page, limit: q.limit, sort: { createdAt: -1, _id: -1 } }));
});

export default router;
