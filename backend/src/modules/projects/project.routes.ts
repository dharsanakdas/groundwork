import { Router } from 'express';
import { z } from 'zod';
import { isManagerOf, requireProject } from '../../auth/access';
import { actorOf, allow } from '../../auth/middleware';
import { forbidden, notFound } from '../../common/http-error';
import { objectId } from '../../common/ids';
import { listQuery } from '../../common/list-query';
import { validate } from '../../common/validate';
import { logActivity } from '../activity/activity.service';
import { Milestone } from './milestone.model';
import { submitMilestone } from './milestone.service';
import { PHASE_STATUSES, PROJECT_STATUSES } from './project.model';
import { createProject, getProject, listProjects, updateProject } from './project.service';

export const projectRoutes = Router();
export const milestoneRoutes = Router();

const listParams = listQuery.extend({
  status: z.enum(PROJECT_STATUSES).optional(),
  managerId: objectId.optional(),
});

projectRoutes.get('/', allow('project:read'), async (req, res) => {
  res.json(await listProjects(actorOf(req), listParams.parse(req.query)));
});

const phaseBody = z.object({
  name: z.string().trim().min(2).max(80),
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
  status: z.enum(PHASE_STATUSES).optional(),
});

const projectBody = z.object({
  name: z.string().trim().min(3).max(120),
  code: z.string().trim().min(2).max(20).optional(),
  description: z.string().trim().max(2000).optional(),
  location: z.object({ address: z.string().trim().max(200).optional(), city: z.string().trim().max(80).optional() }).optional(),
  budget: z.coerce.number().positive(),
  startDate: z.coerce.date(),
  expectedEndDate: z.coerce.date(),
  status: z.enum(PROJECT_STATUSES).optional(),
  managerId: objectId.optional(),
  team: z.array(objectId).max(50).optional(),
  phases: z.array(phaseBody).max(12).optional(),
});

projectRoutes.post('/', allow('project:create'), validate(projectBody), async (req, res) => {
  res.status(201).json(await createProject(actorOf(req), req.body));
});

projectRoutes.get('/:id', allow('project:read'), async (req, res) => {
  res.json(await getProject(actorOf(req), String(req.params.id)));
});

projectRoutes.patch('/:id', allow('project:update'), validate(projectBody.partial()), async (req, res) => {
  res.json(await updateProject(actorOf(req), String(req.params.id), req.body));
});

// ---------------------------------------------------------------- phases

projectRoutes.post('/:id/phases', allow('project:update'), validate(phaseBody), async (req, res) => {
  const actor = actorOf(req);
  const project = await requireProject(actor, String(req.params.id));
  if (!isManagerOf(actor, project)) throw forbidden();
  project.phases.push({ ...req.body, order: project.phases.length });
  await project.save();
  res.status(201).json(project.phases[project.phases.length - 1]);
});

projectRoutes.patch('/:id/phases/:phaseId', allow('project:update'), validate(phaseBody.partial()), async (req, res) => {
  const actor = actorOf(req);
  const project = await requireProject(actor, String(req.params.id));
  if (!isManagerOf(actor, project)) throw forbidden();
  const phase = project.phases.id(String(req.params.phaseId));
  if (!phase) throw notFound('Phase not found');
  phase.set(req.body);
  await project.save();
  await logActivity(actor, {
    action: 'phase.updated',
    resourceType: 'project',
    resourceId: project._id,
    projectId: project._id,
    summary: `updated phase ${phase.name}${req.body.status ? ` to ${String(req.body.status).replace('_', ' ')}` : ''}`,
  });
  res.json(phase);
});

// ---------------------------------------------------------------- milestones

projectRoutes.get('/:id/milestones', allow('project:read'), async (req, res) => {
  const actor = actorOf(req);
  const project = await requireProject(actor, String(req.params.id));
  res.json({ data: await Milestone.find({ orgId: actor.orgId, projectId: project._id }).sort({ dueDate: 1 }).lean() });
});

const milestoneBody = z.object({
  title: z.string().trim().min(3).max(120),
  dueDate: z.coerce.date(),
  phaseId: objectId.optional(),
});

projectRoutes.post('/:id/milestones', allow('milestone:manage'), validate(milestoneBody), async (req, res) => {
  const actor = actorOf(req);
  const project = await requireProject(actor, String(req.params.id));
  if (!isManagerOf(actor, project)) throw forbidden();
  if (req.body.phaseId && !project.phases.id(req.body.phaseId)) throw notFound('Phase not found');
  const milestone = await Milestone.create({ ...req.body, orgId: actor.orgId, projectId: project._id });
  await logActivity(actor, {
    action: 'milestone.created',
    resourceType: 'milestone',
    resourceId: milestone._id,
    projectId: project._id,
    summary: `added milestone "${milestone.title}"`,
  });
  res.status(201).json(milestone.toObject());
});

milestoneRoutes.patch('/:id', allow('milestone:manage'), validate(milestoneBody.partial()), async (req, res) => {
  const actor = actorOf(req);
  const milestone = await Milestone.findOne({ _id: objectId.parse(String(req.params.id)), orgId: actor.orgId });
  if (!milestone) throw notFound('Milestone not found');
  const project = await requireProject(actor, String(milestone.projectId));
  if (!isManagerOf(actor, project)) throw forbidden();
  milestone.set(req.body);
  await milestone.save();
  res.json(milestone.toObject());
});

milestoneRoutes.post(
  '/:id/submit',
  allow('milestone:submit'),
  validate(z.object({ note: z.string().trim().max(300).optional() })),
  async (req, res) => {
    res.json(await submitMilestone(actorOf(req), objectId.parse(String(req.params.id)), req.body.note));
  },
);
