import mongoose, { type ClientSession } from 'mongoose';
import { isManagerOf, requireProject } from '../../auth/access';
import type { Actor } from '../../auth/roles';
import { conflict, forbidden, notFound, ruleViolation } from '../../common/http-error';
import { emitToProject, emitToStaff } from '../../realtime/emitter';
import { logActivity } from '../activity/activity.service';
import { Approval } from '../approvals/approval.model';
import { notifyReviewers, openApproval } from '../approvals/workflow';
import { Expense } from '../expenses/expense.model';
import { Material, withAvailable } from './material.model';
import { MaterialRequest } from './material-request.model';
import { StockMovement } from './stock-movement.model';

/*
 * How over-allocation is prevented
 * --------------------------------
 * Stock is held the moment a request is made, not when it is approved. The hold is one
 * conditional update:
 *
 *   updateOne({ _id, quantity - reserved >= qty }, { $inc: { reserved: qty } })
 *
 * MongoDB evaluates the condition and applies the increment atomically on the document, so
 * when two engineers ask for the last 60 bags at the same moment, exactly one update matches
 * and the other gets "only N available". The request, the hold and the ledger entry are
 * written in one transaction, so a crash can't leave stock reserved without a request.
 */

function hasAvailable(qty: number) {
  return { $expr: { $gte: [{ $subtract: ['$quantity', '$reserved'] }, qty] } };
}

async function broadcastStock(orgId: string, materialId: unknown) {
  const material = await Material.findById(materialId).lean();
  if (material) emitToStaff(orgId, 'inventory:updated', withAvailable(material));
}

// ---------------------------------------------------------------- stock adjustments

export async function adjustStock(actor: Actor, materialId: string, delta: number, reason: string) {
  let updated: InstanceType<typeof Material> | null = null;

  await mongoose.connection.transaction(async (session) => {
    // Removing stock can't eat into what's already reserved for approved/pending requests,
    // which also guarantees quantity never goes negative.
    const filter = delta < 0 ? { _id: materialId, orgId: actor.orgId, ...hasAvailable(-delta) } : { _id: materialId, orgId: actor.orgId };
    const changed = await Material.findOneAndUpdate(filter, { $inc: { quantity: delta } }, { new: true, session });

    if (!changed) {
      const current = await Material.findOne({ _id: materialId, orgId: actor.orgId }).session(session).lean();
      if (!current) throw notFound('Material not found');
      throw conflict(`Only ${current.quantity - current.reserved} ${current.unit} can be removed; the rest is reserved`, {
        available: current.quantity - current.reserved,
      });
    }

    await StockMovement.create(
      [
        {
          orgId: actor.orgId,
          materialId,
          type: delta > 0 ? 'receipt' : 'adjustment',
          quantity: delta,
          quantityAfter: changed.quantity,
          reservedAfter: changed.reserved,
          reason,
          actorId: actor.id,
        },
      ],
      { session },
    );
    updated = changed;
  });

  const material = updated as unknown as InstanceType<typeof Material>;
  await broadcastStock(actor.orgId, materialId);
  await logActivity(actor, {
    action: 'material.adjusted',
    resourceType: 'material',
    resourceId: material._id,
    summary: `${delta > 0 ? 'added' : 'removed'} ${Math.abs(delta)} ${material.unit} of ${material.name}${reason ? ` (${reason})` : ''}`,
  });
  return withAvailable(material.toObject());
}

// ---------------------------------------------------------------- requests

interface CreateRequestInput {
  projectId: string;
  materialId: string;
  quantity: number;
  neededBy?: Date;
  note?: string;
  clientRequestId?: string;
}

export async function createRequest(actor: Actor, input: CreateRequestInput) {
  const project = await requireProject(actor, input.projectId);

  // A retried submit (double click, flaky network) returns the original request.
  if (input.clientRequestId) {
    const existing = await MaterialRequest.findOne({
      orgId: actor.orgId,
      requestedBy: actor.id,
      clientRequestId: input.clientRequestId,
    }).lean();
    if (existing) return { request: existing, duplicate: true };
  }

  let requestId: unknown;
  let approvalDoc: InstanceType<typeof Approval> | undefined;

  try {
    await mongoose.connection.transaction(async (session) => {
      const material = await Material.findOneAndUpdate(
        { _id: input.materialId, orgId: actor.orgId, ...hasAvailable(input.quantity) },
        { $inc: { reserved: input.quantity } },
        { new: true, session },
      );

      if (!material) {
        const current = await Material.findOne({ _id: input.materialId, orgId: actor.orgId }).session(session).lean();
        if (!current) throw notFound('Material not found');
        const available = current.quantity - current.reserved;
        throw conflict(`Not enough ${current.name} in stock: ${available} ${current.unit} available, ${input.quantity} requested`, {
          available,
          requested: input.quantity,
        });
      }

      const [request] = await MaterialRequest.create(
        [
          {
            orgId: actor.orgId,
            projectId: project._id,
            materialId: material._id,
            quantity: input.quantity,
            unitCost: material.unitCost,
            neededBy: input.neededBy,
            note: input.note,
            requestedBy: actor.id,
            clientRequestId: input.clientRequestId,
          },
        ],
        { session },
      );

      await StockMovement.create(
        [
          {
            orgId: actor.orgId,
            materialId: material._id,
            projectId: project._id,
            requestId: request._id,
            type: 'reservation',
            quantity: input.quantity,
            quantityAfter: material.quantity,
            reservedAfter: material.reserved,
            reason: `Requested for ${project.name}`,
            actorId: actor.id,
          },
        ],
        { session },
      );

      const approval = await openApproval(session, actor, {
        type: 'material_request',
        resourceId: request._id,
        projectId: project._id,
        title: `${input.quantity} ${material.unit} ${material.name} for ${project.name}`,
        amount: input.quantity * material.unitCost,
      });
      request.approvalId = approval._id;
      await request.save({ session });

      requestId = request._id;
      approvalDoc = approval;
    });
  } catch (err: any) {
    // Two identical submits that raced past the lookup above: the unique index rejects
    // the second one, its transaction (and the stock hold) rolls back, and we return the first.
    if (err?.code === 11000 && input.clientRequestId) {
      const existing = await MaterialRequest.findOne({
        orgId: actor.orgId,
        requestedBy: actor.id,
        clientRequestId: input.clientRequestId,
      }).lean();
      if (existing) return { request: existing, duplicate: true };
    }
    throw err;
  }

  // assigned inside the transaction callback, which TS's flow analysis can't see
  const approval = approvalDoc as InstanceType<typeof Approval> | undefined;
  const request = await MaterialRequest.findById(requestId)
    .populate('materialId', 'name unit sku')
    .populate('projectId', 'name code')
    .lean();

  await broadcastStock(actor.orgId, input.materialId);
  emitToProject(project._id, 'material-request:updated', request);
  if (approval) {
    emitToStaff(actor.orgId, 'approval:updated', approval.toObject());
    await notifyReviewers(actor, approval);
  }
  await logActivity(actor, {
    action: 'material.requested',
    resourceType: 'material_request',
    resourceId: requestId,
    projectId: project._id,
    summary: `requested ${approval?.title ?? 'material'}`,
  });

  return { request, duplicate: false };
}

/** Approval side effect: the stock is already held, the request just moves on. */
export async function markRequestApproved(session: ClientSession, requestId: string) {
  const updated = await MaterialRequest.findOneAndUpdate(
    { _id: requestId, status: 'pending' },
    { status: 'approved' },
    { new: true, session },
  );
  if (!updated) throw conflict('Material request is no longer pending');
}

/** Rejection / cancellation: give the held stock back. */
export async function releaseRequest(
  session: ClientSession,
  requestId: string,
  actor: Actor,
  outcome: 'rejected' | 'cancelled',
) {
  const request = await MaterialRequest.findOneAndUpdate(
    { _id: requestId, status: 'pending' },
    { status: outcome },
    { new: true, session },
  );
  if (!request) throw conflict('Material request is no longer pending');

  const material = await Material.findOneAndUpdate(
    { _id: request.materialId, reserved: { $gte: request.quantity } },
    { $inc: { reserved: -request.quantity } },
    { new: true, session },
  );
  if (!material) throw conflict('Reserved stock is out of sync for this material');

  await StockMovement.create(
    [
      {
        orgId: request.orgId,
        materialId: material._id,
        projectId: request.projectId,
        requestId: request._id,
        type: 'release',
        quantity: -request.quantity,
        quantityAfter: material.quantity,
        reservedAfter: material.reserved,
        reason: `Request ${outcome}`,
        actorId: actor.id,
      },
    ],
    { session },
  );
}

/** Called after a decision commits, so listeners see the final numbers. */
export async function broadcastRequestStock(orgId: string, requestId: string) {
  const request = await MaterialRequest.findById(requestId).populate('materialId', 'name unit sku').populate('projectId', 'name code').lean();
  if (!request) return;
  emitToProject((request.projectId as { _id?: unknown })?._id, 'material-request:updated', request);
  await broadcastStock(orgId, (request.materialId as { _id?: unknown })?._id);
}

export async function cancelRequest(actor: Actor, requestId: string) {
  const request = await MaterialRequest.findOne({ _id: requestId, orgId: actor.orgId }).lean();
  if (!request) throw notFound('Request not found');
  const project = await requireProject(actor, String(request.projectId));
  if (String(request.requestedBy) !== actor.id && !isManagerOf(actor, project)) {
    throw forbidden('Only the requester or the project manager can cancel this');
  }
  if (request.status !== 'pending') throw ruleViolation('Only pending requests can be cancelled');

  await mongoose.connection.transaction(async (session) => {
    await releaseRequest(session, requestId, actor, 'cancelled');
    await Approval.updateOne(
      { _id: request.approvalId, status: 'pending' },
      {
        $set: { status: 'cancelled', closedAt: new Date() },
        $push: { history: { action: 'cancelled', actorId: actor.id, actorName: actor.name, role: actor.role, at: new Date() } },
      },
      { session },
    );
  });

  await broadcastStock(actor.orgId, request.materialId);
  await logActivity(actor, {
    action: 'material.request_cancelled',
    resourceType: 'material_request',
    resourceId: request._id,
    projectId: request.projectId,
    summary: `cancelled a material request`,
  });
  return MaterialRequest.findById(requestId).lean();
}

/**
 * Site records material actually taken out of the yard against an approved request.
 * Both counters drop together, and the cost lands on the project as an expense.
 */
export async function consumeRequest(actor: Actor, requestId: string, quantity: number) {
  const existing = await MaterialRequest.findOne({ _id: requestId, orgId: actor.orgId }).lean();
  if (!existing) throw notFound('Request not found');
  await requireProject(actor, String(existing.projectId));

  await mongoose.connection.transaction(async (session) => {
    const request = await MaterialRequest.findOneAndUpdate(
      {
        _id: requestId,
        status: 'approved',
        $expr: { $lte: [{ $add: ['$consumed', quantity] }, '$quantity'] },
      },
      { $inc: { consumed: quantity } },
      { new: true, session },
    );
    if (!request) {
      throw ruleViolation(
        existing.status !== 'approved'
          ? 'Only approved requests can be issued'
          : `Only ${existing.quantity - existing.consumed} left on this request`,
      );
    }
    if (request.consumed === request.quantity) {
      request.status = 'fulfilled';
      await request.save({ session });
    }

    const material = await Material.findOneAndUpdate(
      { _id: request.materialId, reserved: { $gte: quantity }, quantity: { $gte: quantity } },
      { $inc: { quantity: -quantity, reserved: -quantity } },
      { new: true, session },
    );
    if (!material) throw conflict('Stock record is out of sync, ask an admin to check this material');

    await StockMovement.create(
      [
        {
          orgId: actor.orgId,
          materialId: material._id,
          projectId: request.projectId,
          requestId: request._id,
          type: 'consumption',
          quantity: -quantity,
          quantityAfter: material.quantity,
          reservedAfter: material.reserved,
          reason: 'Issued to site',
          actorId: actor.id,
        },
      ],
      { session },
    );

    await Expense.create(
      [
        {
          orgId: actor.orgId,
          projectId: request.projectId,
          category: 'material',
          amount: quantity * request.unitCost,
          description: `${quantity} ${material.unit} ${material.name}`,
          sourceType: 'material_request',
          sourceId: request._id,
          createdBy: actor.id,
        },
      ],
      { session },
    );
  });

  const request = await MaterialRequest.findById(requestId)
    .populate('materialId', 'name unit sku')
    .populate('projectId', 'name code')
    .lean();
  await broadcastStock(actor.orgId, existing.materialId);
  emitToProject(existing.projectId, 'material-request:updated', request);
  await logActivity(actor, {
    action: 'material.consumed',
    resourceType: 'material_request',
    resourceId: existing._id,
    projectId: existing.projectId,
    summary: `issued ${quantity} units to site`,
  });
  return request;
}
