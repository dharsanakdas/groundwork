import mongoose, { type ClientSession } from 'mongoose';
import { requireProject } from '../../auth/access';
import type { Actor } from '../../auth/roles';
import { conflict, notFound, ruleViolation } from '../../common/http-error';
import { emitToProject, emitToStaff } from '../../realtime/emitter';
import { logActivity } from '../activity/activity.service';
import type { Approval } from '../approvals/approval.model';
import { notifyReviewers, openApproval } from '../approvals/workflow';
import { Task } from '../tasks/task.model';
import { Milestone } from './milestone.model';

/**
 * Site marks a milestone complete -> it goes to review. A milestone can't be submitted while
 * tasks in its phase are still open, which keeps "done" on the dashboard honest.
 */
export async function submitMilestone(actor: Actor, milestoneId: string, note?: string) {
  const milestone = await Milestone.findOne({ _id: milestoneId, orgId: actor.orgId });
  if (!milestone) throw notFound('Milestone not found');
  const project = await requireProject(actor, String(milestone.projectId));

  if (milestone.status === 'submitted') throw conflict('This milestone is already waiting for review');
  if (milestone.status === 'approved') throw conflict('This milestone is already complete');

  if (milestone.phaseId) {
    const open = await Task.countDocuments({
      orgId: actor.orgId,
      projectId: project._id,
      phaseId: milestone.phaseId,
      status: { $ne: 'done' },
    });
    if (open > 0) throw ruleViolation(`${open} task(s) in this phase are still open`);
  }

  const holder: { approval?: InstanceType<typeof Approval> } = {};
  await mongoose.connection.transaction(async (session) => {
    const updated = await Milestone.findOneAndUpdate(
      { _id: milestone._id, status: { $in: ['open', 'rejected'] } },
      { status: 'submitted' },
      { new: true, session },
    );
    if (!updated) throw conflict('Milestone was updated by someone else, refresh and try again');
    const approval = await openApproval(session, actor, {
      type: 'milestone',
      resourceId: milestone._id,
      projectId: project._id,
      title: `Milestone "${milestone.title}" on ${project.name}${note ? ` — ${note}` : ''}`,
    });
    updated.approvalId = approval._id;
    await updated.save({ session });
    holder.approval = approval;
  });

  const result = await Milestone.findById(milestoneId).lean();
  emitToProject(project._id, 'milestone:updated', result);
  if (holder.approval) {
    emitToStaff(actor.orgId, 'approval:updated', holder.approval.toObject());
    await notifyReviewers(actor, holder.approval);
  }
  await logActivity(actor, {
    action: 'milestone.submitted',
    resourceType: 'milestone',
    resourceId: milestone._id,
    projectId: project._id,
    summary: `submitted milestone "${milestone.title}" for approval`,
  });
  return result;
}

export async function markMilestoneApproved(session: ClientSession, milestoneId: string) {
  const updated = await Milestone.findOneAndUpdate(
    { _id: milestoneId, status: 'submitted' },
    { status: 'approved', completedAt: new Date() },
    { new: true, session },
  );
  if (!updated) throw conflict('Milestone is no longer awaiting approval');
}

export async function markMilestoneRejected(session: ClientSession, milestoneId: string) {
  const updated = await Milestone.findOneAndUpdate(
    { _id: milestoneId, status: 'submitted' },
    { status: 'rejected' },
    { new: true, session },
  );
  if (!updated) throw conflict('Milestone is no longer awaiting approval');
}
