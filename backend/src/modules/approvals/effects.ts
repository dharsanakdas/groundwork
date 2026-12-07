import type { ClientSession } from 'mongoose';
import type { Actor } from '../../auth/roles';
import { markInvoiceApproved, markInvoiceRejected } from '../contractors/invoice.service';
import { broadcastRequestStock, markRequestApproved, releaseRequest } from '../inventory/inventory.service';
import { markMilestoneApproved, markMilestoneRejected } from '../projects/milestone.service';

interface DecidedApproval {
  _id: unknown;
  type: string;
  resourceId: unknown;
}

/**
 * What a final decision does to the underlying record. These run in the same transaction
 * as the approval update: if one throws (e.g. the invoice was changed meanwhile), the
 * decision itself is rolled back and the approval stays pending.
 */
export async function applyApproved(session: ClientSession, approval: DecidedApproval, actor: Actor) {
  switch (approval.type) {
    case 'material_request':
      return markRequestApproved(session, String(approval.resourceId));
    case 'invoice':
      return markInvoiceApproved(session, String(approval.resourceId), actor);
    case 'milestone':
      return markMilestoneApproved(session, String(approval.resourceId));
  }
}

export async function applyRejected(session: ClientSession, approval: DecidedApproval, actor: Actor) {
  switch (approval.type) {
    case 'material_request':
      return releaseRequest(session, String(approval.resourceId), actor, 'rejected');
    case 'invoice':
      return markInvoiceRejected(session, String(approval.resourceId));
    case 'milestone':
      return markMilestoneRejected(session, String(approval.resourceId));
  }
}

/** Post-commit broadcasts for anything whose numbers changed. */
export async function afterDecision(orgId: string, approval: DecidedApproval) {
  if (approval.type === 'material_request') await broadcastRequestStock(orgId, String(approval.resourceId));
}
