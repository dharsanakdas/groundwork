import bcrypt from 'bcryptjs';
import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { actorOf, allow, onlyRoles } from '../../auth/middleware';
import type { Actor } from '../../auth/roles';
import { notFound } from '../../common/http-error';
import { oid, objectId } from '../../common/ids';
import { findPage, listQuery, searchRegex, sortSpec } from '../../common/list-query';
import { validate } from '../../common/validate';
import { logActivity } from '../activity/activity.service';
import { User } from '../users/user.model';
import { Assignment } from './assignment.model';
import { Contractor, TRADES } from './contractor.model';
import { Invoice } from './invoice.model';

const router = Router();

const query = listQuery.extend({
  trade: z.enum(TRADES).optional(),
  status: z.enum(['active', 'inactive']).optional(),
});

router.get('/', allow('contractor:read'), async (req, res) => {
  const actor = actorOf(req);
  const q = query.parse(req.query);
  const filter: Record<string, unknown> = { orgId: actor.orgId };
  if (q.trade) filter.trade = q.trade;
  if (q.status) filter.status = q.status;
  const rx = searchRegex(q.q);
  if (rx) filter.$or = [{ companyName: rx }, { contactName: rx }, { email: rx }];

  const page = await findPage(Contractor, filter, {
    page: q.page,
    limit: q.limit,
    sort: sortSpec(q.sort, ['companyName', 'rating', 'createdAt', 'trade'], 'companyName'),
  });

  // active assignment counts and committed value for the rows on this page
  const ids = page.data.map((c) => c._id);
  const work = await Assignment.aggregate<{ _id: unknown; active: number; agreed: number }>([
    { $match: { orgId: oid(actor.orgId), contractorId: { $in: ids } } },
    {
      $group: {
        _id: '$contractorId',
        active: { $sum: { $cond: [{ $eq: ['$status', 'active'] }, 1, 0] } },
        agreed: { $sum: '$agreedCost' },
      },
    },
  ]);
  res.json({
    ...page,
    data: page.data.map((c) => {
      const w = work.find((row) => String(row._id) === String(c._id));
      return { ...c, activeAssignments: w?.active ?? 0, totalAgreed: w?.agreed ?? 0 };
    }),
  });
});

async function contractorProfile(actor: Actor, contractorId: string) {
  const contractor = await Contractor.findOne({ _id: contractorId, orgId: actor.orgId }).populate('userId', 'name email lastLoginAt').lean();
  if (!contractor) throw notFound('Contractor not found');
  const [assignments, invoices] = await Promise.all([
    Assignment.find({ orgId: actor.orgId, contractorId }).populate('projectId', 'name code status').sort({ createdAt: -1 }).lean(),
    Invoice.find({ orgId: actor.orgId, contractorId }).populate('projectId', 'name code').sort({ createdAt: -1 }).lean(),
  ]);
  const sum = (list: { amount: number }[]) => list.reduce((acc, i) => acc + i.amount, 0);
  return {
    ...contractor,
    assignments,
    invoices,
    totals: {
      agreed: assignments.filter((a) => a.status !== 'cancelled').reduce((acc, a) => acc + a.agreedCost, 0),
      invoiced: sum(invoices.filter((i) => i.status !== 'rejected')),
      approved: sum(invoices.filter((i) => i.status === 'approved' || i.status === 'paid')),
      paid: sum(invoices.filter((i) => i.status === 'paid')),
    },
  };
}

// a contractor's own company profile
router.get('/me', onlyRoles('contractor'), async (req, res) => {
  const actor = actorOf(req);
  if (!actor.contractorId) throw notFound('No contractor profile is linked to this account');
  res.json(await contractorProfile(actor, actor.contractorId));
});

router.get('/:id', allow('contractor:read'), async (req, res) => {
  res.json(await contractorProfile(actorOf(req), objectId.parse(req.params.id)));
});

const contractorBody = z.object({
  companyName: z.string().trim().min(2).max(120),
  contactName: z.string().trim().min(2).max(80),
  email: z.string().trim().email(),
  phone: z.string().trim().max(20).optional(),
  trade: z.enum(TRADES),
  licenseNo: z.string().trim().max(40).optional(),
  rating: z.coerce.number().min(0).max(5).optional(),
  status: z.enum(['active', 'inactive']).optional(),
  // optional portal login for the contractor
  password: z.string().min(8).optional(),
});

router.post('/', allow('contractor:manage'), validate(contractorBody), async (req, res) => {
  const actor = actorOf(req);
  const { password, ...body } = req.body as z.infer<typeof contractorBody>;

  let contractorId: unknown;
  await mongoose.connection.transaction(async (session) => {
    const [contractor] = await Contractor.create([{ ...body, orgId: actor.orgId }], { session });
    if (password) {
      const [user] = await User.create(
        [
          {
            orgId: actor.orgId,
            name: body.contactName,
            email: body.email,
            passwordHash: await bcrypt.hash(password, 10),
            role: 'contractor',
            title: body.companyName,
            contractorId: contractor._id,
          },
        ],
        { session },
      );
      contractor.userId = user._id;
      await contractor.save({ session });
    }
    contractorId = contractor._id;
  });

  await logActivity(actor, {
    action: 'contractor.created',
    resourceType: 'contractor',
    resourceId: contractorId,
    summary: `added contractor ${body.companyName}`,
  });
  res.status(201).json(await Contractor.findById(contractorId).lean());
});

router.patch('/:id', allow('contractor:manage'), validate(contractorBody.omit({ password: true }).partial()), async (req, res) => {
  const actor = actorOf(req);
  const contractor = await Contractor.findOneAndUpdate(
    { _id: objectId.parse(req.params.id), orgId: actor.orgId },
    { $set: req.body },
    { new: true, runValidators: true },
  ).lean();
  if (!contractor) throw notFound('Contractor not found');
  res.json(contractor);
});

export default router;
