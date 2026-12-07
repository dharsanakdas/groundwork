import { Router } from 'express';
import { z } from 'zod';
import { isManagerOf, requireProject, scopeToProjects } from '../../auth/access';
import { actorOf, allow } from '../../auth/middleware';
import { forbidden } from '../../common/http-error';
import { objectId } from '../../common/ids';
import { findPage, listQuery, searchRegex, sortSpec } from '../../common/list-query';
import { validate } from '../../common/validate';
import { logActivity } from '../activity/activity.service';
import { EXPENSE_CATEGORIES, Expense } from './expense.model';

const router = Router();

const query = listQuery.extend({
  projectId: objectId.optional(),
  category: z.enum(EXPENSE_CATEGORIES).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

router.get('/', allow('expense:read'), async (req, res) => {
  const actor = actorOf(req);
  const q = query.parse(req.query);
  const base: Record<string, unknown> = {};
  if (q.category) base.category = q.category;
  if (q.from || q.to) {
    base.incurredOn = { ...(q.from && { $gte: q.from }), ...(q.to && { $lte: q.to }) };
  }
  const rx = searchRegex(q.q);
  if (rx) base.description = rx;
  const filter = await scopeToProjects(actor, base, q.projectId);

  res.json(
    await findPage(Expense, filter, {
      page: q.page,
      limit: q.limit,
      sort: sortSpec(q.sort, ['incurredOn', 'amount', 'category'], '-incurredOn'),
      populate: [
        { path: 'projectId', select: 'name code' },
        { path: 'createdBy', select: 'name' },
      ],
    }),
  );
});

const expenseBody = z.object({
  projectId: objectId,
  // material and contractor costs are recorded automatically from issues and invoices
  category: z.enum(['labour', 'equipment', 'permits', 'other']),
  amount: z.coerce.number().positive(),
  description: z.string().trim().min(3).max(300),
  incurredOn: z.coerce.date().optional(),
});

router.post('/', allow('expense:create'), validate(expenseBody), async (req, res) => {
  const actor = actorOf(req);
  const body = req.body as z.infer<typeof expenseBody>;
  const project = await requireProject(actor, body.projectId);
  if (!isManagerOf(actor, project)) throw forbidden('Only the project manager can log expenses here');

  const expense = await Expense.create({ ...body, orgId: actor.orgId, createdBy: actor.id, sourceType: 'manual' });
  await logActivity(actor, {
    action: 'expense.created',
    resourceType: 'expense',
    resourceId: expense._id,
    projectId: project._id,
    summary: `logged ₹${body.amount.toLocaleString('en-IN')} ${body.category} expense`,
  });
  res.status(201).json(expense.toObject());
});

export default router;
