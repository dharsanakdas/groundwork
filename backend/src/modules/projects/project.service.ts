import type { Types } from 'mongoose';
import { isManagerOf, projectFilter, requireProject } from '../../auth/access';
import type { Actor } from '../../auth/roles';
import { badRequest, forbidden } from '../../common/http-error';
import { oid } from '../../common/ids';
import { findPage, searchRegex, sortSpec, type ListQuery } from '../../common/list-query';
import { logActivity } from '../activity/activity.service';
import { Expense } from '../expenses/expense.model';
import { notify } from '../notifications/notification.service';
import { Task } from '../tasks/task.model';
import { User } from '../users/user.model';
import { Milestone } from './milestone.model';
import { Project } from './project.model';

/** Task progress and spend for a set of projects, in two grouped queries instead of N. */
export async function projectStats(orgId: string, projectIds: Types.ObjectId[]) {
  const match = { orgId: oid(orgId), projectId: { $in: projectIds } };
  const [tasks, spend] = await Promise.all([
    Task.aggregate<{ _id: Types.ObjectId; total: number; done: number; overdue: number }>([
      { $match: match },
      {
        $group: {
          _id: '$projectId',
          total: { $sum: 1 },
          done: { $sum: { $cond: [{ $eq: ['$status', 'done'] }, 1, 0] } },
          overdue: {
            $sum: {
              $cond: [{ $and: [{ $ne: ['$status', 'done'] }, { $lt: ['$dueDate', new Date()] }, { $ne: ['$dueDate', null] }] }, 1, 0],
            },
          },
        },
      },
    ]),
    Expense.aggregate<{ _id: Types.ObjectId; spent: number }>([
      { $match: match },
      { $group: { _id: '$projectId', spent: { $sum: '$amount' } } },
    ]),
  ]);

  const byId = new Map<string, { progress: number; tasksTotal: number; tasksDone: number; overdueTasks: number; spent: number }>();
  for (const id of projectIds) {
    const t = tasks.find((row) => String(row._id) === String(id));
    const s = spend.find((row) => String(row._id) === String(id));
    byId.set(String(id), {
      tasksTotal: t?.total ?? 0,
      tasksDone: t?.done ?? 0,
      overdueTasks: t?.overdue ?? 0,
      progress: t && t.total > 0 ? Math.round((t.done / t.total) * 100) : 0,
      spent: s?.spent ?? 0,
    });
  }
  return byId;
}

export async function listProjects(actor: Actor, q: ListQuery & { status?: string; managerId?: string }) {
  const filter: Record<string, unknown> = await projectFilter(actor);
  if (q.status) filter.status = q.status;
  if (q.managerId) filter.managerId = q.managerId;
  const rx = searchRegex(q.q);
  if (rx) {
    const text = [{ name: rx }, { code: rx }, { 'location.city': rx }];
    // keep the access $or intact
    filter.$and = [{ $or: text }];
  }

  const page = await findPage(Project, filter, {
    page: q.page,
    limit: q.limit,
    sort: sortSpec(q.sort, ['name', 'code', 'budget', 'startDate', 'expectedEndDate', 'createdAt', 'status'], '-createdAt'),
    populate: [{ path: 'managerId', select: 'name' }],
    select: '-phases',
  });

  const stats = await projectStats(
    actor.orgId,
    page.data.map((p) => p._id),
  );
  return {
    ...page,
    data: page.data.map((p) => {
      const s = stats.get(String(p._id))!;
      return { ...p, ...s, overBudget: s.spent > p.budget };
    }),
  };
}

export async function getProject(actor: Actor, projectId: string) {
  const project = await requireProject(actor, projectId);
  await project.populate([
    { path: 'managerId', select: 'name email title' },
    { path: 'team', select: 'name email role title' },
  ]);
  const [stats, milestones] = await Promise.all([
    projectStats(actor.orgId, [project._id]),
    Milestone.find({ orgId: actor.orgId, projectId: project._id }).sort({ dueDate: 1 }).lean(),
  ]);
  const s = stats.get(String(project._id))!;
  return {
    ...project.toObject(),
    ...s,
    overBudget: s.spent > project.budget,
    milestones,
    canManage: isManagerOf(actor, { managerId: (project.managerId as unknown as { _id: unknown })?._id }),
  };
}

async function assertTeam(orgId: string, managerId: string, team: string[]) {
  const ids = [...new Set([managerId, ...team])];
  const users = await User.find({ _id: { $in: ids }, orgId, active: true }).select('role').lean();
  if (users.length !== ids.length) throw badRequest('Some team members are not part of this organization');
  const manager = users.find((u) => String(u._id) === managerId);
  if (manager?.role !== 'project_manager' && manager?.role !== 'org_admin') {
    throw badRequest('The project manager must have the Project Manager role');
  }
  if (users.some((u) => u.role === 'contractor')) {
    throw badRequest('Contractors join projects through work assignments, not the team list');
  }
  return ids;
}

interface ProjectInput {
  name: string;
  code?: string;
  description?: string;
  location?: { address?: string; city?: string };
  budget: number;
  startDate: Date;
  expectedEndDate: Date;
  status?: string;
  managerId?: string;
  team?: string[];
  phases?: { name: string; startDate?: Date; endDate?: Date }[];
}

export async function createProject(actor: Actor, input: ProjectInput) {
  if (input.expectedEndDate <= input.startDate) throw badRequest('Completion date must be after the start date');
  const managerId = input.managerId ?? actor.id;
  if (actor.role === 'project_manager' && managerId !== actor.id) {
    throw forbidden('Project managers can only create projects they manage');
  }
  const team = await assertTeam(actor.orgId, managerId, input.team ?? []);

  const code = input.code ?? `GW-${String((await Project.countDocuments({ orgId: actor.orgId })) + 101)}`;
  const project = await Project.create({
    ...input,
    code,
    orgId: actor.orgId,
    managerId,
    team,
    phases: (input.phases ?? []).map((p, i) => ({ ...p, order: i })),
  });

  await notify(actor.orgId, team, {
    type: 'project',
    title: 'Added to a project',
    body: project.name,
    link: `/projects/${project._id}`,
    exclude: actor.id,
  });
  await logActivity(actor, {
    action: 'project.created',
    resourceType: 'project',
    resourceId: project._id,
    projectId: project._id,
    summary: `created project ${project.name}`,
  });
  return project.toObject();
}

export async function updateProject(actor: Actor, projectId: string, input: Partial<ProjectInput>) {
  const project = await requireProject(actor, projectId);
  if (!isManagerOf(actor, project)) throw forbidden('Only the project manager or an admin can edit this project');

  const before = project.team.map(String);
  if (input.team || input.managerId) {
    input.team = await assertTeam(actor.orgId, input.managerId ?? String(project.managerId), input.team ?? before);
  }
  const { phases: _ignored, ...rest } = input;
  project.set(rest);
  if (project.expectedEndDate <= project.startDate) throw badRequest('Completion date must be after the start date');
  await project.save();

  const added = project.team.map(String).filter((id) => !before.includes(id));
  if (added.length) {
    await notify(actor.orgId, added, {
      type: 'project',
      title: 'Added to a project',
      body: project.name,
      link: `/projects/${project._id}`,
      exclude: actor.id,
    });
  }
  await logActivity(actor, {
    action: 'project.updated',
    resourceType: 'project',
    resourceId: project._id,
    projectId: project._id,
    summary: `updated ${Object.keys(rest).join(', ')} on ${project.name}`,
  });
  return project.toObject();
}
