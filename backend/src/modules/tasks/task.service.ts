import type { Types } from 'mongoose';
import { requireProject } from '../../auth/access';
import type { Actor } from '../../auth/roles';
import { badRequest, conflict, forbidden, HttpError, notFound, ruleViolation } from '../../common/http-error';
import { emitToProject, emitToUser } from '../../realtime/emitter';
import { logActivity } from '../activity/activity.service';
import { Assignment } from '../contractors/assignment.model';
import { notify } from '../notifications/notification.service';
import { User } from '../users/user.model';
import { Task, type TaskStatus } from './task.model';

const POPULATE = [
  { path: 'assigneeId', select: 'name role' },
  { path: 'dependsOn', select: 'title status' },
];

const STATUS_LABEL: Record<TaskStatus, string> = {
  todo: 'To do',
  in_progress: 'In progress',
  review: 'In review',
  done: 'Done',
};

export async function findTask(actor: Actor, taskId: string) {
  const task = await Task.findOne({ _id: taskId, orgId: actor.orgId });
  if (!task) throw notFound('Task not found');
  await requireProject(actor, String(task.projectId));
  if (actor.role === 'contractor' && String(task.assigneeId) !== actor.id) throw notFound('Task not found');
  return task;
}

// ---------------------------------------------------------------- dependency rules

/**
 * Dependencies must be tasks in the same project and must not form a cycle.
 * The whole project's graph is loaded once (a project has hundreds of tasks at most) and
 * walked from each new prerequisite; reaching the task itself means a cycle.
 */
async function assertValidDependencies(orgId: string, projectId: string, taskId: string | null, deps: string[]) {
  const unique = [...new Set(deps)];
  if (taskId && unique.includes(taskId)) throw badRequest('A task cannot depend on itself');
  if (unique.length === 0) return unique;

  const graph = await Task.find({ orgId, projectId }).select('_id dependsOn').lean();
  const edges = new Map(graph.map((t) => [String(t._id), (t.dependsOn ?? []).map(String)]));
  const missing = unique.filter((id) => !edges.has(id));
  if (missing.length) throw badRequest('Dependencies must be tasks from the same project');

  if (taskId) {
    const stack = [...unique];
    const seen = new Set<string>();
    while (stack.length) {
      const current = stack.pop()!;
      if (current === taskId) throw ruleViolation('That would create a circular dependency');
      if (seen.has(current)) continue;
      seen.add(current);
      stack.push(...(edges.get(current) ?? []));
    }
  }
  return unique;
}

async function assertPrerequisitesDone(deps: unknown[]) {
  if (!deps.length) return;
  const blocking = await Task.find({ _id: { $in: deps }, status: { $ne: 'done' } })
    .select('title status')
    .lean();
  if (blocking.length) {
    const names = blocking.map((t) => `"${t.title}"`).join(', ');
    throw ruleViolation(`Blocked: finish ${names} first`, {
      blockedBy: blocking.map((t) => ({ _id: t._id, title: t.title, status: t.status })),
    });
  }
}

/** Reopening a task that others already relied on would make their "done" a lie. */
async function assertNoFinishedDependents(taskId: unknown) {
  const dependents = await Task.find({ dependsOn: taskId, status: 'done' }).select('title').lean();
  if (dependents.length) {
    throw ruleViolation(`Can't reopen: ${dependents.map((t) => `"${t.title}"`).join(', ')} already depend on it being done`);
  }
}

async function assertAssignable(actor: Actor, project: { _id: unknown; managerId: unknown; team: unknown[] }, userId: string) {
  const user = await User.findOne({ _id: userId, orgId: actor.orgId, active: true }).select('role contractorId').lean();
  if (!user) throw badRequest('Assignee not found in this organization');
  if (user.role === 'contractor') {
    const onProject = await Assignment.exists({ orgId: actor.orgId, projectId: project._id, contractorId: user.contractorId });
    if (!onProject) throw badRequest('That contractor has no work assignment on this project');
    return;
  }
  const team = [String(project.managerId), ...project.team.map(String)];
  if (!team.includes(userId) && user.role !== 'org_admin') throw badRequest('Assignee is not on the project team');
}

// ---------------------------------------------------------------- queries

export async function getBoard(actor: Actor, projectId: string) {
  const project = await requireProject(actor, projectId);
  const filter: Record<string, unknown> = { orgId: actor.orgId, projectId: project._id };
  if (actor.role === 'contractor') filter.assigneeId = actor.id;
  const tasks = await Task.find(filter).sort({ status: 1, order: 1 }).limit(1000).populate(POPULATE).lean();
  return { project: { _id: project._id, name: project.name, phases: project.phases }, tasks };
}

// ---------------------------------------------------------------- writes

interface TaskInput {
  projectId: string;
  title: string;
  description?: string;
  status?: TaskStatus;
  priority?: string;
  assigneeId?: string | null;
  dueDate?: Date | null;
  dependsOn?: string[];
  phaseId?: string;
  recurrence?: string;
}

export async function createTask(actor: Actor, input: TaskInput) {
  const project = await requireProject(actor, input.projectId);
  const dependsOn = await assertValidDependencies(actor.orgId, String(project._id), null, input.dependsOn ?? []);
  if (input.assigneeId) await assertAssignable(actor, project, input.assigneeId);
  if (input.phaseId && !project.phases.id(input.phaseId)) throw badRequest('Phase not found on this project');

  const status = input.status ?? 'todo';
  if (status === 'done') await assertPrerequisitesDone(dependsOn);

  const last = await Task.findOne({ orgId: actor.orgId, projectId: project._id, status }).sort({ order: -1 }).select('order').lean();
  const task = await Task.create({
    ...input,
    status,
    dependsOn,
    orgId: actor.orgId,
    projectId: project._id,
    createdBy: actor.id,
    order: (last?.order ?? 0) + 1000,
    completedAt: status === 'done' ? new Date() : null,
  });
  await task.populate(POPULATE);
  const payload = task.toObject();

  emitToProject(project._id, 'task:created', payload);
  if (input.assigneeId) emitToUser(input.assigneeId, 'task:created', payload);
  if (input.assigneeId) {
    await notify(actor.orgId, [input.assigneeId], {
      type: 'assignment',
      title: 'New task assigned to you',
      body: `${task.title} · ${project.name}`,
      link: `/projects/${project._id}?tab=board&task=${task._id}`,
      exclude: actor.id,
    });
  }
  await logActivity(actor, {
    action: 'task.created',
    resourceType: 'task',
    resourceId: task._id,
    projectId: project._id,
    summary: `created task "${task.title}"`,
  });
  return payload;
}

type TaskChanges = Partial<Omit<TaskInput, 'projectId'>> & { order?: number };

/**
 * Optimistic concurrency: the client sends the version it last saw. The write only applies
 * if nobody else saved in between; otherwise the client gets 409 with the current task and
 * decides (the board auto-rebases a pure move, see frontend useMoveTask).
 */
export async function updateTask(actor: Actor, taskId: string, version: number, changes: TaskChanges) {
  const current = await findTask(actor, taskId);
  const project = await requireProject(actor, String(current.projectId));

  if (actor.role === 'contractor') {
    const allowed = ['status', 'order'];
    if (Object.keys(changes).some((key) => !allowed.includes(key))) {
      throw forbidden('Contractors can only move their own tasks between columns');
    }
  }

  const set: Record<string, unknown> = { ...changes };
  if (changes.dependsOn) {
    set.dependsOn = await assertValidDependencies(actor.orgId, String(project._id), taskId, changes.dependsOn);
  }
  if (changes.assigneeId) await assertAssignable(actor, project, changes.assigneeId);
  if (changes.phaseId && !project.phases.id(changes.phaseId)) throw badRequest('Phase not found on this project');
  if ('dueDate' in changes) set.reminderSentAt = null;

  const nextStatus = changes.status ?? current.status;
  const completing = nextStatus === 'done' && current.status !== 'done';
  const reopening = current.status === 'done' && nextStatus !== 'done';
  if (nextStatus === 'done') {
    await assertPrerequisitesDone((set.dependsOn as Types.ObjectId[] | undefined) ?? current.dependsOn);
  }
  if (reopening) await assertNoFinishedDependents(current._id);
  if (completing) set.completedAt = new Date();
  if (reopening) set.completedAt = null;

  const updated = await Task.findOneAndUpdate(
    { _id: current._id, orgId: actor.orgId, version },
    { $set: set, $inc: { version: 1 } },
    { new: true },
  ).populate(POPULATE);

  if (!updated) {
    const latest = await Task.findById(current._id).populate(POPULATE).lean();
    throw new HttpError(409, 'Someone else changed this task while you were editing it', { current: latest });
  }

  const payload = updated.toObject();
  emitToProject(project._id, 'task:updated', payload);
  // assignees not in the project room (contractors) still get their own card's changes;
  // a previous assignee is told too so the card can leave their board
  for (const userId of new Set([current.assigneeId, changes.assigneeId].filter(Boolean).map(String))) {
    emitToUser(userId, 'task:updated', payload);
  }

  if (changes.assigneeId && String(current.assigneeId) !== changes.assigneeId) {
    await notify(actor.orgId, [changes.assigneeId], {
      type: 'assignment',
      title: 'Task assigned to you',
      body: `${updated.title} · ${project.name}`,
      link: `/projects/${project._id}?tab=board&task=${updated._id}`,
      exclude: actor.id,
    });
  }

  const moved = changes.status && changes.status !== current.status;
  await logActivity(actor, {
    action: moved ? 'task.moved' : 'task.updated',
    resourceType: 'task',
    resourceId: updated._id,
    projectId: project._id,
    summary: moved
      ? `moved "${updated.title}" to ${STATUS_LABEL[changes.status as TaskStatus]}`
      : `updated "${updated.title}"`,
    meta: moved ? { from: current.status, to: changes.status } : { fields: Object.keys(changes) },
  });

  if (completing && updated.recurrence !== 'none') await scheduleNextOccurrence(actor, updated);
  return payload;
}

const RECURRENCE_DAYS: Record<string, number> = { daily: 1, weekly: 7, monthly: 30 };

/** Recurring tasks (site inspections, safety walks) spawn their next copy when completed. */
async function scheduleNextOccurrence(actor: Actor, task: InstanceType<typeof Task>) {
  const days = RECURRENCE_DAYS[task.recurrence];
  if (!days) return;
  const base = task.dueDate ?? new Date();
  const dueDate = new Date(base.getTime() + days * 24 * 60 * 60 * 1000);
  const assigneeId = (task.assigneeId as unknown as { _id?: unknown })?._id ?? task.assigneeId;
  await createTask(actor, {
    projectId: String(task.projectId),
    title: task.title,
    description: task.description,
    priority: task.priority,
    assigneeId: assigneeId ? String(assigneeId) : null,
    dueDate,
    phaseId: task.phaseId ? String(task.phaseId) : undefined,
    recurrence: task.recurrence,
  });
}

export async function deleteTask(actor: Actor, taskId: string) {
  const task = await findTask(actor, taskId);
  const dependents = await Task.countDocuments({ dependsOn: task._id });
  if (dependents > 0) throw conflict(`${dependents} other task(s) depend on this one; remove those links first`);
  await task.deleteOne();
  emitToProject(task.projectId, 'task:deleted', { _id: task._id, projectId: task.projectId });
  await logActivity(actor, {
    action: 'task.deleted',
    resourceType: 'task',
    resourceId: task._id,
    projectId: task.projectId,
    summary: `deleted task "${task.title}"`,
  });
}
