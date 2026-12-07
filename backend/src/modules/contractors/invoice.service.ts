import mongoose, { type ClientSession } from 'mongoose';
import { requireProject } from '../../auth/access';
import type { Actor } from '../../auth/roles';
import { conflict, forbidden, notFound, ruleViolation } from '../../common/http-error';
import { emitToStaff, emitToUser } from '../../realtime/emitter';
import { logActivity } from '../activity/activity.service';
import type { Approval } from '../approvals/approval.model';
import { notifyReviewers, openApproval } from '../approvals/workflow';
import { Expense } from '../expenses/expense.model';
import { notify } from '../notifications/notification.service';
import { Assignment } from './assignment.model';
import { Contractor } from './contractor.model';
import { Invoice } from './invoice.model';

interface InvoiceInput {
  assignmentId: string;
  number: string;
  amount: number;
  description?: string;
  documentId?: string;
}

/** Sum of everything billed against an assignment that hasn't been rejected. */
async function billedSoFar(assignmentId: unknown, session?: ClientSession) {
  const [row] = await Invoice.aggregate<{ total: number }>([
    { $match: { assignmentId, status: { $ne: 'rejected' } } },
    { $group: { _id: null, total: { $sum: '$amount' } } },
  ]).session(session ?? null);
  return row?.total ?? 0;
}

export async function submitInvoice(actor: Actor, input: InvoiceInput) {
  if (!actor.contractorId) throw forbidden('Only contractor accounts can submit invoices');
  const assignment = await Assignment.findOne({ _id: input.assignmentId, orgId: actor.orgId, contractorId: actor.contractorId });
  if (!assignment) throw notFound('Work assignment not found');
  if (assignment.status === 'cancelled') throw ruleViolation('This assignment was cancelled');
  const project = await requireProject(actor, String(assignment.projectId));

  const holder: { approval?: InstanceType<typeof Approval>; invoiceId?: unknown } = {};
  await mongoose.connection.transaction(async (session) => {
    // Lock-free guard against billing more than the agreed cost: re-read the running total
    // inside the transaction. Two concurrent invoices both touch this assignment (we bump
    // its updatedAt below), so one of the transactions will conflict and retry with the new total.
    const billed = await billedSoFar(assignment._id, session);
    if (billed + input.amount > assignment.agreedCost) {
      throw ruleViolation(
        `Invoice exceeds the agreed cost: ₹${(assignment.agreedCost - billed).toLocaleString('en-IN')} left to bill`,
        { remaining: assignment.agreedCost - billed },
      );
    }
    await Assignment.updateOne({ _id: assignment._id }, { $set: { updatedAt: new Date() } }, { session });

    const [invoice] = await Invoice.create(
      [
        {
          orgId: actor.orgId,
          projectId: assignment.projectId,
          contractorId: actor.contractorId,
          assignmentId: assignment._id,
          number: input.number,
          amount: input.amount,
          description: input.description,
          documentId: input.documentId,
          submittedBy: actor.id,
        },
      ],
      { session },
    );
    const contractor = await Contractor.findById(actor.contractorId).session(session).lean();
    const approval = await openApproval(session, actor, {
      type: 'invoice',
      resourceId: invoice._id,
      projectId: assignment.projectId,
      title: `Invoice ${input.number} from ${contractor?.companyName ?? 'contractor'} (${assignment.title})`,
      amount: input.amount,
    });
    invoice.approvalId = approval._id;
    await invoice.save({ session });
    holder.approval = approval;
    holder.invoiceId = invoice._id;
  });

  if (holder.approval) {
    emitToStaff(actor.orgId, 'approval:updated', holder.approval.toObject());
    await notifyReviewers(actor, holder.approval);
  }
  await logActivity(actor, {
    action: 'invoice.submitted',
    resourceType: 'invoice',
    resourceId: holder.invoiceId,
    projectId: project._id,
    summary: `submitted invoice ${input.number} for ₹${input.amount.toLocaleString('en-IN')}`,
  });
  return Invoice.findById(holder.invoiceId).lean();
}

/** Approval side effect: the invoice becomes payable and its cost hits the project budget. */
export async function markInvoiceApproved(session: ClientSession, invoiceId: string, actor: Actor) {
  const invoice = await Invoice.findOneAndUpdate(
    { _id: invoiceId, status: 'pending' },
    { status: 'approved', approvedAt: new Date() },
    { new: true, session },
  );
  if (!invoice) throw conflict('Invoice is no longer pending');

  await Expense.create(
    [
      {
        orgId: invoice.orgId,
        projectId: invoice.projectId,
        category: 'contractor',
        amount: invoice.amount,
        description: `Invoice ${invoice.number}`,
        sourceType: 'invoice',
        sourceId: invoice._id,
        createdBy: actor.id,
      },
    ],
    { session },
  );
}

export async function markInvoiceRejected(session: ClientSession, invoiceId: string) {
  const invoice = await Invoice.findOneAndUpdate({ _id: invoiceId, status: 'pending' }, { status: 'rejected' }, { new: true, session });
  if (!invoice) throw conflict('Invoice is no longer pending');
}

export async function markInvoicePaid(actor: Actor, invoiceId: string) {
  const invoice = await Invoice.findOneAndUpdate(
    { _id: invoiceId, orgId: actor.orgId, status: 'approved' },
    { status: 'paid', paidAt: new Date() },
    { new: true },
  ).lean();
  if (!invoice) {
    const exists = await Invoice.findOne({ _id: invoiceId, orgId: actor.orgId }).select('status').lean();
    if (!exists) throw notFound('Invoice not found');
    throw ruleViolation(`Only approved invoices can be paid (this one is ${exists.status})`);
  }

  if (invoice.submittedBy) {
    await notify(actor.orgId, [invoice.submittedBy], {
      type: 'approval',
      title: 'Invoice paid',
      body: `Invoice ${invoice.number} · ₹${invoice.amount.toLocaleString('en-IN')}`,
      link: '/my-work',
    });
    emitToUser(invoice.submittedBy, 'invoice:updated', invoice);
  }
  await logActivity(actor, {
    action: 'invoice.paid',
    resourceType: 'invoice',
    resourceId: invoice._id,
    projectId: invoice.projectId,
    summary: `marked invoice ${invoice.number} as paid`,
  });
  return invoice;
}
