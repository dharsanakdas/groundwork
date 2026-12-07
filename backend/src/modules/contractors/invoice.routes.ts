import { Router } from 'express';
import { z } from 'zod';
import { scopeToProjects } from '../../auth/access';
import { actorOf, allow } from '../../auth/middleware';
import { objectId } from '../../common/ids';
import { findPage, listQuery, searchRegex, sortSpec } from '../../common/list-query';
import { validate } from '../../common/validate';
import { INVOICE_STATUSES, Invoice } from './invoice.model';
import { markInvoicePaid, submitInvoice } from './invoice.service';

const router = Router();

const query = listQuery.extend({
  status: z.enum(INVOICE_STATUSES).optional(),
  projectId: objectId.optional(),
  contractorId: objectId.optional(),
});

router.get('/', allow('invoice:read'), async (req, res) => {
  const actor = actorOf(req);
  const q = query.parse(req.query);
  const base: Record<string, unknown> = {};
  if (q.status) base.status = q.status;
  if (q.contractorId) base.contractorId = q.contractorId;
  if (actor.role === 'contractor') base.contractorId = actor.contractorId;
  const rx = searchRegex(q.q);
  if (rx) base.number = rx;
  const filter = await scopeToProjects(actor, base, q.projectId);

  res.json(
    await findPage(Invoice, filter, {
      page: q.page,
      limit: q.limit,
      sort: sortSpec(q.sort, ['createdAt', 'amount', 'status'], '-createdAt'),
      populate: [
        { path: 'projectId', select: 'name code' },
        { path: 'contractorId', select: 'companyName' },
        { path: 'assignmentId', select: 'title agreedCost' },
      ],
    }),
  );
});

const invoiceBody = z.object({
  assignmentId: objectId,
  number: z.string().trim().min(2).max(40),
  amount: z.coerce.number().positive(),
  description: z.string().trim().max(1000).optional(),
  documentId: objectId.optional(),
});

router.post('/', allow('invoice:submit'), validate(invoiceBody), async (req, res) => {
  res.status(201).json(await submitInvoice(actorOf(req), req.body));
});

router.post('/:id/pay', allow('invoice:pay'), async (req, res) => {
  res.json(await markInvoicePaid(actorOf(req), objectId.parse(req.params.id)));
});

export default router;
