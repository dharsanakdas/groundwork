import { Router } from 'express';
import { z } from 'zod';
import { accessibleProjectIds } from '../../auth/access';
import { actorOf, allow } from '../../auth/middleware';
import { notFound } from '../../common/http-error';
import { objectId } from '../../common/ids';
import { findPage, listQuery, searchRegex, sortSpec } from '../../common/list-query';
import { validate } from '../../common/validate';
import { APPROVAL_TYPES } from '../organizations/organization.model';
import { Approval } from './approval.model';
import { decide } from './decide';

const router = Router();

const query = listQuery.extend({
  status: z.enum(['pending', 'approved', 'rejected', 'cancelled']).optional(),
  type: z.enum(APPROVAL_TYPES).optional(),
  projectId: objectId.optional(),
  // only the ones waiting on me
  actionable: z.enum(['true', 'false']).optional(),
});

router.get('/', allow('approval:read'), async (req, res) => {
  const actor = actorOf(req);
  const q = query.parse(req.query);
  const filter: Record<string, unknown> = { orgId: actor.orgId };

  const ids = await accessibleProjectIds(actor);
  if (q.projectId) {
    if (ids && !ids.some((id) => String(id) === q.projectId)) throw notFound('Project not found');
    filter.projectId = q.projectId;
  } else if (ids) {
    filter.projectId = { $in: ids };
  }
  // site engineers only see their own requests
  if (actor.role === 'site_engineer') filter.requestedBy = actor.id;
  if (q.status) filter.status = q.status;
  if (q.type) filter.type = q.type;
  if (q.actionable === 'true') {
    filter.status = 'pending';
    // the stage at index currentStage must be for my role
    filter.$expr = { $eq: [{ $arrayElemAt: ['$stages.role', '$currentStage'] }, actor.role] };
    filter.requestedBy = { $ne: actor.id };
  }
  const rx = searchRegex(q.q);
  if (rx) filter.title = rx;

  res.json(
    await findPage(Approval, filter, {
      page: q.page,
      limit: q.limit,
      sort: sortSpec(q.sort, ['createdAt', 'amount', 'updatedAt'], '-createdAt'),
      populate: [
        { path: 'projectId', select: 'name code' },
        { path: 'requestedBy', select: 'name role' },
      ],
    }),
  );
});

router.get('/:id', allow('approval:read'), async (req, res) => {
  const actor = actorOf(req);
  const approval = await Approval.findOne({ _id: objectId.parse(req.params.id), orgId: actor.orgId })
    .populate('projectId', 'name code')
    .populate('requestedBy', 'name role')
    .lean();
  const ids = await accessibleProjectIds(actor);
  const visible =
    approval &&
    (!ids || ids.some((id) => String(id) === String((approval.projectId as { _id?: unknown })?._id))) &&
    (actor.role !== 'site_engineer' || String((approval.requestedBy as { _id?: unknown })?._id) === actor.id);
  if (!visible) throw notFound('Approval not found');
  res.json(approval);
});

const decisionBody = z.object({ comment: z.string().trim().max(1000).optional() });

router.post('/:id/approve', allow('approval:decide'), validate(decisionBody), async (req, res) => {
  res.json(await decide(actorOf(req), objectId.parse(req.params.id), 'approve', req.body.comment));
});

router.post('/:id/reject', allow('approval:decide'), validate(decisionBody), async (req, res) => {
  res.json(await decide(actorOf(req), objectId.parse(req.params.id), 'reject', req.body.comment));
});

export default router;
