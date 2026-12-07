import { Router } from 'express';
import { z } from 'zod';
import { scopeToProjects } from '../../auth/access';
import { actorOf, allow } from '../../auth/middleware';
import { objectId } from '../../common/ids';
import { findPage, listQuery, searchRegex, sortSpec } from '../../common/list-query';
import { validate } from '../../common/validate';
import { emitToProject, emitToUser } from '../../realtime/emitter';
import { logActivity } from '../activity/activity.service';
import { ProjectDocument } from '../documents/document.model';
import { contractorVisibility } from '../documents/document.routes';
import { notify } from '../notifications/notification.service';
import { TaskComment } from './comment.model';
import { RECURRENCE, TASK_PRIORITIES, TASK_STATUSES, Task } from './task.model';
import { createTask, deleteTask, findTask, getBoard, updateTask } from './task.service';

const router = Router();

const query = listQuery.extend({
  projectId: objectId.optional(),
  status: z.enum(TASK_STATUSES).optional(),
  priority: z.enum(TASK_PRIORITIES).optional(),
  assigneeId: objectId.optional(),
  mine: z.enum(['true', 'false']).optional(),
  overdue: z.enum(['true', 'false']).optional(),
});

router.get('/', allow('task:read'), async (req, res) => {
  const actor = actorOf(req);
  const q = query.parse(req.query);
  const base: Record<string, unknown> = {};
  if (q.status) base.status = q.status;
  if (q.priority) base.priority = q.priority;
  if (q.assigneeId) base.assigneeId = q.assigneeId;
  if (q.mine === 'true' || actor.role === 'contractor') base.assigneeId = actor.id;
  if (q.overdue === 'true') {
    base.status = { $ne: 'done' };
    base.dueDate = { $lt: new Date() };
  }
  const rx = searchRegex(q.q);
  if (rx) base.title = rx;

  const filter = await scopeToProjects(actor, base, q.projectId);
  res.json(
    await findPage(Task, filter, {
      page: q.page,
      limit: q.limit,
      sort: sortSpec(q.sort, ['dueDate', 'priority', 'createdAt', 'title', 'status', 'updatedAt'], 'dueDate'),
      populate: [
        { path: 'assigneeId', select: 'name' },
        { path: 'projectId', select: 'name code' },
      ],
    }),
  );
});

router.get('/board/:projectId', allow('task:read'), async (req, res) => {
  res.json(await getBoard(actorOf(req), objectId.parse(req.params.projectId)));
});

const createBody = z.object({
  projectId: objectId,
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().max(4000).optional(),
  status: z.enum(TASK_STATUSES).optional(),
  priority: z.enum(TASK_PRIORITIES).optional(),
  assigneeId: objectId.nullable().optional(),
  dueDate: z.coerce.date().nullable().optional(),
  dependsOn: z.array(objectId).max(20).optional(),
  phaseId: objectId.optional(),
  recurrence: z.enum(RECURRENCE).optional(),
});

router.post('/', allow('task:create'), validate(createBody), async (req, res) => {
  res.status(201).json(await createTask(actorOf(req), req.body));
});

router.get('/:id', allow('task:read'), async (req, res) => {
  const actor = actorOf(req);
  const task = await findTask(actor, objectId.parse(req.params.id));
  await task.populate([
    { path: 'assigneeId', select: 'name role' },
    { path: 'dependsOn', select: 'title status' },
    { path: 'createdBy', select: 'name' },
  ]);
  const [attachments, dependents] = await Promise.all([
    ProjectDocument.find({ taskId: task._id, ...contractorVisibility(actor) }).populate('uploadedBy', 'name').sort({ createdAt: -1 }).lean(),
    Task.find({ dependsOn: task._id }).select('title status').lean(),
  ]);
  res.json({ ...task.toObject(), attachments, dependents });
});

const updateBody = createBody
  .omit({ projectId: true })
  .partial()
  .extend({
    version: z.number().int().positive(),
    order: z.number().optional(),
  });

router.patch('/:id', allow('task:update'), validate(updateBody), async (req, res) => {
  const { version, ...changes } = req.body as z.infer<typeof updateBody>;
  res.json(await updateTask(actorOf(req), objectId.parse(req.params.id), version, changes));
});

router.delete('/:id', allow('task:delete'), async (req, res) => {
  await deleteTask(actorOf(req), objectId.parse(req.params.id));
  res.status(204).end();
});

// ---------------------------------------------------------------- comments

router.get('/:id/comments', allow('task:read'), async (req, res) => {
  const actor = actorOf(req);
  const task = await findTask(actor, objectId.parse(req.params.id));
  const comments = await TaskComment.find({ taskId: task._id }).sort({ createdAt: 1 }).populate('authorId', 'name role').lean();
  res.json({ data: comments });
});

router.post(
  '/:id/comments',
  allow('task:comment'),
  validate(z.object({ body: z.string().trim().min(1).max(2000) })),
  async (req, res) => {
    const actor = actorOf(req);
    const task = await findTask(actor, objectId.parse(req.params.id));
    const comment = await TaskComment.create({
      orgId: actor.orgId,
      projectId: task.projectId,
      taskId: task._id,
      authorId: actor.id,
      body: req.body.body,
    });
    await comment.populate('authorId', 'name role');
    const payload = comment.toObject();

    emitToProject(task.projectId, 'comment:created', payload);
    if (task.assigneeId) emitToUser(task.assigneeId, 'comment:created', payload);
    // people on the thread hear about new replies
    const participants = await TaskComment.distinct('authorId', { taskId: task._id });
    await notify(actor.orgId, [task.assigneeId, task.createdBy, ...participants], {
      type: 'comment',
      title: `${actor.name} commented`,
      body: `on "${task.title}": ${req.body.body.slice(0, 120)}`,
      link: `/projects/${task.projectId}?tab=board&task=${task._id}`,
      exclude: actor.id,
    });
    await logActivity(actor, {
      action: 'task.commented',
      resourceType: 'task',
      resourceId: task._id,
      projectId: task.projectId,
      summary: `commented on "${task.title}"`,
    });
    res.status(201).json(payload);
  },
);

export default router;
