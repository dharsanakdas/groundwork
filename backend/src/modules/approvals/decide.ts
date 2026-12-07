import mongoose from 'mongoose';
import { requireProject } from '../../auth/access';
import { ROLE_LABELS, type Actor, type Role } from '../../auth/roles';
import { badRequest, conflict, forbidden, notFound } from '../../common/http-error';
import { emitToStaff, emitToUser } from '../../realtime/emitter';
import { logActivity } from '../activity/activity.service';
import { notify } from '../notifications/notification.service';
import { Approval } from './approval.model';
import { afterDecision, applyApproved, applyRejected } from './effects';
import { notifyReviewers } from './workflow';

export type Decision = 'approve' | 'reject';

/**
 * Rules enforced here, on the server, regardless of what the UI shows:
 *  - only the role named on the current stage can act (no skipping ahead, not even super admin)
 *  - a PM can only act on projects they belong to
 *  - nobody reviews their own request, and nobody signs off two stages of the same request
 *  - rejecting needs a comment
 *  - the stage moves with a compare-and-set on (status, currentStage), so two reviewers
 *    clicking at the same moment can't both win
 */
export async function decide(actor: Actor, approvalId: string, decision: Decision, comment?: string) {
  const note = comment?.trim() || undefined;
  if (decision === 'reject' && !note) throw badRequest('Add a comment explaining the rejection');

  let decided: InstanceType<typeof Approval> | null = null;

  await mongoose.connection.transaction(async (session) => {
    const approval = await Approval.findOne({ _id: approvalId, orgId: actor.orgId }).session(session);
    if (!approval) throw notFound('Approval not found');
    if (approval.status !== 'pending') throw conflict(`This request was already ${approval.status}`);

    const index = approval.currentStage;
    const stage = approval.stages[index];
    if (!stage) throw conflict('Approval has no open stage');

    if (stage.role !== actor.role) {
      throw forbidden(`This step is waiting on a ${ROLE_LABELS[stage.role as Role] ?? stage.role}`);
    }
    if (String(approval.requestedBy) === actor.id) throw forbidden("You can't review your own request");
    if (approval.stages.some((s) => s.reviewerId && String(s.reviewerId) === actor.id)) {
      throw conflict('You have already reviewed this request');
    }
    if (actor.role === 'project_manager') await requireProject(actor, String(approval.projectId));

    const now = new Date();
    const isLast = index === approval.stages.length - 1;
    const set: Record<string, unknown> = {
      [`stages.${index}.status`]: decision === 'approve' ? 'approved' : 'rejected',
      [`stages.${index}.reviewerId`]: actor.id,
      [`stages.${index}.reviewerName`]: actor.name,
      [`stages.${index}.comment`]: note,
      [`stages.${index}.decidedAt`]: now,
    };
    if (decision === 'reject') {
      set.status = 'rejected';
      set.closedAt = now;
    } else if (isLast) {
      set.status = 'approved';
      set.closedAt = now;
    } else {
      set.currentStage = index + 1;
      set[`stages.${index + 1}.status`] = 'pending';
    }

    const updated = await Approval.findOneAndUpdate(
      { _id: approval._id, status: 'pending', currentStage: index },
      {
        $set: set,
        $push: {
          history: {
            action: decision === 'approve' ? 'approved' : 'rejected',
            actorId: actor.id,
            actorName: actor.name,
            role: actor.role,
            stage: index,
            comment: note,
            at: now,
          },
        },
      },
      { new: true, session },
    );
    if (!updated) throw conflict('Someone else reviewed this request a moment ago');

    if (updated.status === 'approved') await applyApproved(session, updated, actor);
    if (updated.status === 'rejected') await applyRejected(session, updated, actor);
    decided = updated;
  });

  const approval = decided as unknown as InstanceType<typeof Approval>;
  const payload = approval.toObject();
  emitToStaff(actor.orgId, 'approval:updated', payload);
  emitToUser(approval.requestedBy, 'approval:updated', payload);
  if (approval.status !== 'pending') await afterDecision(actor.orgId, approval);

  if (approval.status === 'pending') {
    await notifyReviewers(actor, approval);
  } else {
    await notify(actor.orgId, [approval.requestedBy], {
      type: 'approval',
      title: approval.status === 'approved' ? 'Request approved' : 'Request rejected',
      body: `${approval.title}${note ? ` — "${note}"` : ''}`,
      link: `/approvals?focus=${approval._id}`,
      exclude: actor.id,
    });
  }

  await logActivity(actor, {
    action: `approval.${decision === 'approve' ? 'approved' : 'rejected'}`,
    resourceType: approval.type,
    resourceId: approval.resourceId,
    projectId: approval.projectId,
    summary: `${decision === 'approve' ? 'approved' : 'rejected'} ${approval.title}${
      approval.status === 'pending' ? ' (sent to next reviewer)' : ''
    }`,
  });

  return payload;
}
