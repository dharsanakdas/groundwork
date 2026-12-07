import type { FilterQuery, Types } from 'mongoose';
import { notFound } from '../common/http-error';
import { isObjectId } from '../common/ids';
import { Assignment } from '../modules/contractors/assignment.model';
import { Project } from '../modules/projects/project.model';
import type { Actor } from './roles';

/**
 * Which projects a user can see inside their organization:
 *  - org admins (and super admins acting in the org): all of them
 *  - project managers / site engineers: projects they manage or are on the team of
 *  - contractors: projects where their company has a work assignment
 * Every project-bound query in the app goes through this, together with the orgId filter.
 */
export async function projectFilter(actor: Actor): Promise<FilterQuery<any>> {
  const base = { orgId: actor.orgId };
  switch (actor.role) {
    case 'super_admin':
    case 'org_admin':
      return base;
    case 'project_manager':
    case 'site_engineer':
      return { ...base, $or: [{ managerId: actor.id }, { team: actor.id }] };
    case 'contractor': {
      const ids = actor.contractorId
        ? await Assignment.distinct('projectId', { orgId: actor.orgId, contractorId: actor.contractorId })
        : [];
      return { ...base, _id: { $in: ids } };
    }
  }
}

/** null means "every project in the org" so callers can skip the $in. */
export async function accessibleProjectIds(actor: Actor): Promise<Types.ObjectId[] | null> {
  if (actor.role === 'org_admin' || actor.role === 'super_admin') return null;
  return (await Project.distinct('_id', await projectFilter(actor))) as Types.ObjectId[];
}

export async function requireProject(actor: Actor, projectId: string) {
  if (!isObjectId(projectId)) throw notFound('Project not found');
  // $and instead of spreading: the contractor filter already has an _id clause.
  const project = await Project.findOne({ $and: [{ _id: projectId }, await projectFilter(actor)] });
  // 404 rather than 403 so other tenants' ids can't be probed.
  if (!project) throw notFound('Project not found');
  return project;
}

/** Narrow a filter to the projects the actor can see, optionally to a single project. */
export async function scopeToProjects<T extends Record<string, unknown>>(actor: Actor, filter: T, projectId?: string) {
  if (projectId) {
    await requireProject(actor, projectId);
    return { ...filter, orgId: actor.orgId, projectId };
  }
  const ids = await accessibleProjectIds(actor);
  return ids ? { ...filter, orgId: actor.orgId, projectId: { $in: ids } } : { ...filter, orgId: actor.orgId };
}

export const isManagerOf = (actor: Actor, project: { managerId?: unknown }) =>
  actor.role === 'org_admin' ||
  actor.role === 'super_admin' ||
  (actor.role === 'project_manager' && String(project.managerId) === actor.id);
