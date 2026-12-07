import type { Actor } from '../../auth/roles';
import { emitToProject } from '../../realtime/emitter';
import { Activity } from './activity.model';

interface ActivityInput {
  action: string;
  resourceType: string;
  resourceId: unknown;
  projectId?: unknown;
  summary: string;
  meta?: Record<string, unknown>;
}

/**
 * Written after the main change has committed. If this insert fails we log and move on:
 * losing an audit line is bad, but failing the user's request after the fact is worse.
 */
export async function logActivity(actor: Actor, input: ActivityInput) {
  try {
    const entry = await Activity.create({
      orgId: actor.orgId,
      projectId: input.projectId ?? null,
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.role,
      action: input.action,
      resourceType: input.resourceType,
      resourceId: input.resourceId,
      summary: input.summary,
      meta: input.meta,
    });
    if (input.projectId) emitToProject(input.projectId, 'activity:new', entry.toObject());
    return entry;
  } catch (err) {
    console.error('[activity] failed to record', input.action, err);
    return null;
  }
}
