import { Router } from 'express';
import { z } from 'zod';
import { isManagerOf, requireProject, scopeToProjects } from '../../auth/access';
import { actorOf, allow } from '../../auth/middleware';
import { badRequest, forbidden, notFound, ruleViolation } from '../../common/http-error';
import { objectId } from '../../common/ids';
import { findPage, listQuery, sortSpec } from '../../common/list-query';
import { validate } from '../../common/validate';
import { emitToProject } from '../../realtime/emitter';
import { logActivity } from '../activity/activity.service';
import { notify } from '../notifications/notification.service';
import { Project } from '../projects/project.model';
import { Assignment } from './assignment.model';
import { Contractor } from './contractor.model';
import { Invoice } from './invoice.model';

const router = Router();

const query = listQuery.extend({
  projectId: objectId.optional(),
  contractorId: objectId.optional(),
  status: z.enum(['active', 'completed', 'cancelled']).optional(),
});

router.get('/', allow('assignment:read'), async (req, res) => {
  const actor = actorOf(req);
  const q = query.parse(req.query);
  const base: Record<string, unknown> = {};
  if (q.status) base.status = q.status;
  if (q.contractorId) base.contractorId = q.contractorId;
  // contractors never see another company's work, whatever they pass
  if (actor.role === 'contractor') base.contractorId = actor.contractorId;
  const filter = await scopeToProjects(actor, base, q.projectId);

  res.json(
    await findPage(Assignment, filter, {
      page: q.page,
      limit: q.limit,
      sort: sortSpec(q.sort, ['createdAt', 'agreedCost', 'progress', 'endDate'], '-createdAt'),
      populate: [
        { path: 'projectId', select: 'name code' },
        { path: 'contractorId', select: 'companyName trade' },
      ],
    }),
  );
});

const createBody = z.object({
  projectId: objectId,
  contractorId: objectId,
  title: z.string().trim().min(3).max(120),
  scope: z.string().trim().max(2000).optional(),
  agreedCost: z.coerce.number().positive(),
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
});

router.post('/', allow('assignment:manage'), validate(createBody), async (req, res) => {
  const actor = actorOf(req);
  const body = req.body as z.infer<typeof createBody>;
  const project = await requireProject(actor, body.projectId);
  if (!isManagerOf(actor, project)) throw forbidden('Only the project manager can hire for this project');
  const contractor = await Contractor.findOne({ _id: body.contractorId, orgId: actor.orgId, status: 'active' }).lean();
  if (!contractor) throw badRequest('Contractor not found or inactive');

  const assignment = await Assignment.create({ ...body, orgId: actor.orgId });
  if (contractor.userId) {
    await notify(actor.orgId, [contractor.userId], {
      type: 'assignment',
      title: 'New work assignment',
      body: `${assignment.title} · ${project.name}`,
      link: '/my-work',
    });
  }
  await logActivity(actor, {
    action: 'assignment.created',
    resourceType: 'assignment',
    resourceId: assignment._id,
    projectId: project._id,
    summary: `assigned "${assignment.title}" to ${contractor.companyName} for ₹${body.agreedCost.toLocaleString('en-IN')}`,
  });
  res.status(201).json(assignment.toObject());
});

const updateBody = createBody
  .pick({ title: true, scope: true, agreedCost: true, startDate: true, endDate: true })
  .partial()
  .extend({ status: z.enum(['active', 'completed', 'cancelled']).optional() });

router.patch('/:id', allow('assignment:manage'), validate(updateBody), async (req, res) => {
  const actor = actorOf(req);
  const assignment = await Assignment.findOne({ _id: objectId.parse(req.params.id), orgId: actor.orgId });
  if (!assignment) throw notFound('Assignment not found');
  const project = await requireProject(actor, String(assignment.projectId));
  if (!isManagerOf(actor, project)) throw forbidden();

  if (req.body.agreedCost !== undefined) {
    const billed = await Invoice.aggregate<{ total: number }>([
      { $match: { assignmentId: assignment._id, status: { $ne: 'rejected' } } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]);
    if ((billed[0]?.total ?? 0) > req.body.agreedCost) {
      throw ruleViolation('Agreed cost cannot be lower than what has already been invoiced');
    }
  }
  assignment.set(req.body);
  await assignment.save();
  res.json(assignment.toObject());
});

const progressBody = z.object({
  percent: z.coerce.number().int().min(0).max(100),
  note: z.string().trim().max(1000).optional(),
  photoId: objectId.optional(),
});

/** Contractor reports progress on their own assignment. Progress can't go backwards. */
router.post('/:id/progress', allow('progress:submit'), validate(progressBody), async (req, res) => {
  const actor = actorOf(req);
  const body = req.body as z.infer<typeof progressBody>;
  const assignment = await Assignment.findOne({
    _id: objectId.parse(req.params.id),
    orgId: actor.orgId,
    contractorId: actor.contractorId,
  });
  if (!assignment) throw notFound('Assignment not found');
  if (assignment.status !== 'active') throw ruleViolation('This assignment is closed');
  if (body.percent < assignment.progress) {
    throw ruleViolation(`Progress is already at ${assignment.progress}%`);
  }

  // conditional push so two quick submissions can't interleave and lower the number
  const updated = await Assignment.findOneAndUpdate(
    { _id: assignment._id, progress: { $lte: body.percent } },
    {
      $set: { progress: body.percent },
      $push: { progressUpdates: { percent: body.percent, note: body.note, photoId: body.photoId, submittedBy: actor.id } },
    },
    { new: true },
  ).lean();
  if (!updated) throw ruleViolation('Progress was updated meanwhile, refresh and try again');

  const project = await Project.findById(assignment.projectId).select('name managerId').lean();
  emitToProject(assignment.projectId, 'assignment:updated', updated);
  await notify(actor.orgId, [project?.managerId], {
    type: 'project',
    title: 'Progress update',
    body: `${assignment.title}: ${body.percent}%${body.note ? ` — ${body.note}` : ''}`,
    link: `/projects/${assignment.projectId}?tab=contractors`,
  });
  await logActivity(actor, {
    action: 'assignment.progress',
    resourceType: 'assignment',
    resourceId: assignment._id,
    projectId: assignment.projectId,
    summary: `reported ${body.percent}% on "${assignment.title}"`,
  });
  res.json(updated);
});

export default router;
