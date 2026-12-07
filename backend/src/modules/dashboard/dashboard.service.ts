import type { Types } from 'mongoose';
import { accessibleProjectIds, requireProject } from '../../auth/access';
import type { Actor } from '../../auth/roles';
import { oid } from '../../common/ids';
import { Approval } from '../approvals/approval.model';
import { Assignment } from '../contractors/assignment.model';
import { Contractor } from '../contractors/contractor.model';
import { Invoice } from '../contractors/invoice.model';
import { Expense } from '../expenses/expense.model';
import { MaterialRequest } from '../inventory/material-request.model';
import { Milestone } from '../projects/milestone.model';
import { Project } from '../projects/project.model';
import { projectStats } from '../projects/project.service';
import { Task } from '../tasks/task.model';

async function resolveScope(actor: Actor, projectId?: string) {
  if (projectId) {
    const project = await requireProject(actor, projectId);
    return [project._id as Types.ObjectId];
  }
  const ids = await accessibleProjectIds(actor);
  if (ids) return ids;
  return (await Project.distinct('_id', { orgId: actor.orgId })) as Types.ObjectId[];
}

function monthsBack(count: number) {
  const now = new Date();
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (count - 1 - i), 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
}

export async function dashboard(actor: Actor, projectId?: string) {
  const projectIds = await resolveScope(actor, projectId);
  const org = oid(actor.orgId);
  const inProjects = { orgId: org, projectId: { $in: projectIds } };
  const now = new Date();
  const months = monthsBack(6);
  const since = new Date(`${months[0]}-01T00:00:00.000Z`);

  const [projects, taskStatus, delayedMilestones, upcomingMilestones, pendingRequests, pendingApprovals, contractorIds, expenseMonthly, expenseCategories, stats] =
    await Promise.all([
      Project.find({ _id: { $in: projectIds } }).select('name code status budget expectedEndDate location').lean(),
      Task.aggregate<{ _id: string; count: number }>([
        { $match: inProjects },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      Milestone.countDocuments({ ...inProjects, status: { $ne: 'approved' }, dueDate: { $lt: now } }),
      Milestone.find({ ...inProjects, status: { $ne: 'approved' } })
        .sort({ dueDate: 1 })
        .limit(6)
        .populate('projectId', 'name code')
        .lean(),
      MaterialRequest.countDocuments({ ...inProjects, status: 'pending' }),
      Approval.countDocuments({ ...inProjects, status: 'pending' }),
      Assignment.distinct('contractorId', { ...inProjects, status: 'active' }),
      Expense.aggregate<{ _id: string; amount: number }>([
        { $match: { ...inProjects, incurredOn: { $gte: since } } },
        { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$incurredOn' } }, amount: { $sum: '$amount' } } },
      ]),
      Expense.aggregate<{ _id: string; amount: number }>([
        { $match: inProjects },
        { $group: { _id: '$category', amount: { $sum: '$amount' } } },
        { $sort: { amount: -1 } },
      ]),
      projectStats(actor.orgId, projectIds),
    ]);

  const count = (status: string) => taskStatus.find((s) => s._id === status)?.count ?? 0;
  const totalTasks = taskStatus.reduce((acc, s) => acc + s.count, 0);
  const estimatedBudget = projects.reduce((acc, p) => acc + p.budget, 0);
  const actualExpenses = [...stats.values()].reduce((acc, s) => acc + s.spent, 0);

  const projectRows = projects
    .map((p) => {
      const s = stats.get(String(p._id))!;
      return {
        _id: p._id,
        name: p.name,
        code: p.code,
        status: p.status,
        budget: p.budget,
        spent: s.spent,
        utilization: p.budget > 0 ? Math.round((s.spent / p.budget) * 100) : 0,
        overBudget: s.spent > p.budget,
        progress: s.progress,
        overdueTasks: s.overdueTasks,
        expectedEndDate: p.expectedEndDate,
      };
    })
    .sort((a, b) => b.utilization - a.utilization);

  return {
    totals: {
      projects: projects.length,
      activeSites: projects.filter((p) => p.status === 'active').length,
      contractors:
        actor.role === 'contractor'
          ? contractorIds.length
          : projectId
            ? contractorIds.length
            : await Contractor.countDocuments({ orgId: actor.orgId, status: 'active' }),
      pendingTasks: totalTasks - count('done'),
      delayedMilestones,
      materialRequests: pendingRequests,
      pendingApprovals,
      estimatedBudget,
      actualExpenses,
      overallProgress: totalTasks > 0 ? Math.round((count('done') / totalTasks) * 100) : 0,
      overBudgetProjects: projectRows.filter((p) => p.overBudget).length,
    },
    taskStatus: ['todo', 'in_progress', 'review', 'done'].map((status) => ({ status, count: count(status) })),
    expensesByMonth: months.map((month) => ({ month, amount: expenseMonthly.find((m) => m._id === month)?.amount ?? 0 })),
    expensesByCategory: expenseCategories.map((c) => ({ category: c._id, amount: c.amount })),
    projects: projectRows,
    upcomingMilestones: upcomingMilestones.map((m) => ({ ...m, delayed: m.dueDate < now })),
  };
}

/** Budget view for one project: spend by category, what's committed but not yet spent. */
export async function projectBudget(actor: Actor, projectId: string) {
  const project = await requireProject(actor, projectId);
  const match = { orgId: oid(actor.orgId), projectId: project._id };

  const [byCategory, pendingInvoices, openRequests, contractorPaid] = await Promise.all([
    Expense.aggregate<{ _id: string; amount: number }>([
      { $match: match },
      { $group: { _id: '$category', amount: { $sum: '$amount' } } },
    ]),
    Invoice.aggregate<{ total: number }>([
      { $match: { ...match, status: 'pending' } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]),
    // held stock not yet issued is money the project has spoken for
    MaterialRequest.aggregate<{ total: number }>([
      { $match: { ...match, status: { $in: ['pending', 'approved'] } } },
      { $group: { _id: null, total: { $sum: { $multiply: [{ $subtract: ['$quantity', '$consumed'] }, '$unitCost'] } } } },
    ]),
    Invoice.aggregate<{ total: number }>([
      { $match: { ...match, status: 'paid' } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]),
  ]);

  const spent = byCategory.reduce((acc, c) => acc + c.amount, 0);
  const committed = (pendingInvoices[0]?.total ?? 0) + (openRequests[0]?.total ?? 0);
  return {
    budget: project.budget,
    spent,
    committed,
    remaining: project.budget - spent,
    projected: spent + committed,
    utilization: project.budget > 0 ? Math.round((spent / project.budget) * 100) : 0,
    overBudget: spent > project.budget,
    atRisk: spent <= project.budget && spent + committed > project.budget,
    contractorPaid: contractorPaid[0]?.total ?? 0,
    byCategory: byCategory.map((c) => ({ category: c._id, amount: c.amount })),
  };
}
