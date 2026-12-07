import type { ClientSession, Types } from 'mongoose';
import type { Actor } from '../../auth/roles';
import { notify } from '../notifications/notification.service';
import { DEFAULT_APPROVAL_RULES, Organization, type ApprovalType, type StageRule } from '../organizations/organization.model';
import { Project } from '../projects/project.model';
import { User } from '../users/user.model';
import { Approval } from './approval.model';

interface OpenApprovalInput {
  type: ApprovalType;
  resourceId: Types.ObjectId | string;
  projectId: Types.ObjectId | string;
  title: string;
  amount?: number;
}

/** Builds the stage list from the org's rules at the moment the request is submitted. */
export async function buildStages(orgId: string, type: ApprovalType, amount: number, session?: ClientSession) {
  const org = await Organization.findById(orgId).session(session ?? null).lean();
  const configured = (org?.approvalRules?.[type] as StageRule[] | undefined) ?? DEFAULT_APPROVAL_RULES[type];
  const applicable = configured.filter((rule) => amount >= (rule.minAmount ?? 0));
  const rules = applicable.length > 0 ? applicable : [{ role: 'org_admin' }];
  return rules.map((rule, index) => ({ role: rule.role, status: index === 0 ? 'pending' : 'waiting' }));
}

/** Must run inside the caller's transaction so the resource and its approval are created together. */
export async function openApproval(session: ClientSession, actor: Actor, input: OpenApprovalInput) {
  const amount = input.amount ?? 0;
  const stages = await buildStages(actor.orgId, input.type, amount, session);
  const [approval] = await Approval.create(
    [
      {
        orgId: actor.orgId,
        projectId: input.projectId,
        type: input.type,
        resourceId: input.resourceId,
        title: input.title,
        amount,
        requestedBy: actor.id,
        stages,
        currentStage: 0,
        status: 'pending',
        history: [{ action: 'submitted', actorId: actor.id, actorName: actor.name, role: actor.role, stage: 0 }],
      },
    ],
    { session },
  );
  return approval;
}

/** Who can act on a stage: the project's manager for PM stages, every org admin otherwise. */
export async function reviewersFor(orgId: string, projectId: unknown, role: string): Promise<string[]> {
  if (role === 'project_manager') {
    const project = await Project.findById(projectId).select('managerId team').lean();
    if (!project) return [];
    const pms = await User.find({
      orgId,
      role: 'project_manager',
      active: true,
      _id: { $in: [project.managerId, ...(project.team ?? [])] },
    })
      .select('_id')
      .lean();
    return pms.map((u) => String(u._id));
  }
  const users = await User.find({ orgId, role, active: true }).select('_id').lean();
  return users.map((u) => String(u._id));
}

export async function notifyReviewers(
  actor: Actor,
  approval: { _id: unknown; projectId: unknown; title: string; stages: { role: string }[]; currentStage: number },
) {
  const stage = approval.stages[approval.currentStage];
  if (!stage) return;
  const reviewers = await reviewersFor(actor.orgId, approval.projectId, stage.role);
  await notify(actor.orgId, reviewers, {
    type: 'approval',
    title: 'Approval needed',
    body: approval.title,
    link: `/approvals?focus=${approval._id}`,
    exclude: actor.id,
  });
}
