import bcrypt from 'bcryptjs';
import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { actorOf, allow, onlyRoles } from '../../auth/middleware';
import { ROLES } from '../../auth/roles';
import { notFound } from '../../common/http-error';
import { validate } from '../../common/validate';
import { Project } from '../projects/project.model';
import { User } from '../users/user.model';
import { APPROVAL_TYPES, Organization } from './organization.model';

const router = Router();

router.get('/', onlyRoles('super_admin'), async (_req, res) => {
  const orgs = await Organization.find().sort({ name: 1 }).lean();
  const [userCounts, projectCounts] = await Promise.all([
    User.aggregate([{ $match: { orgId: { $ne: null } } }, { $group: { _id: '$orgId', count: { $sum: 1 } } }]),
    Project.aggregate([{ $group: { _id: '$orgId', count: { $sum: 1 } } }]),
  ]);
  const count = (rows: { _id: unknown; count: number }[], id: unknown) =>
    rows.find((r) => String(r._id) === String(id))?.count ?? 0;

  res.json({
    data: orgs.map((o) => ({ ...o, users: count(userCounts, o._id), projects: count(projectCounts, o._id) })),
  });
});

const createOrgBody = z.object({
  name: z.string().trim().min(2).max(120),
  city: z.string().trim().max(80).optional(),
  admin: z.object({
    name: z.string().trim().min(2),
    email: z.string().trim().email(),
    password: z.string().min(8),
  }),
});

router.post('/', onlyRoles('super_admin'), validate(createOrgBody), async (req, res) => {
  const body = req.body as z.infer<typeof createOrgBody>;
  const slug = body.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');

  let result: { org: unknown; admin: unknown } | undefined;
  await mongoose.connection.transaction(async (session) => {
    const [org] = await Organization.create([{ name: body.name, city: body.city, slug }], { session });
    const [admin] = await User.create(
      [
        {
          orgId: org._id,
          name: body.admin.name,
          email: body.admin.email,
          passwordHash: await bcrypt.hash(body.admin.password, 10),
          role: 'org_admin',
          title: 'Administrator',
        },
      ],
      { session },
    );
    result = { org: org.toObject(), admin: { id: admin.id, name: admin.name, email: admin.email } };
  });
  res.status(201).json(result);
});

router.get('/current', async (req, res) => {
  const actor = actorOf(req);
  const org = await Organization.findById(actor.orgId).lean();
  if (!org) throw notFound('Organization not found');
  res.json(org);
});

const stageRule = z.object({
  role: z.enum(ROLES).refine((r) => r !== 'super_admin' && r !== 'contractor', 'This role cannot review'),
  minAmount: z.coerce.number().min(0).default(0),
});

const rulesBody = z
  .object(Object.fromEntries(APPROVAL_TYPES.map((t) => [t, z.array(stageRule).min(1).max(4)])))
  .partial();

router.put('/current/approval-rules', allow('org:configure'), validate(rulesBody), async (req, res) => {
  const actor = actorOf(req);
  const set: Record<string, unknown> = {};
  for (const [type, rules] of Object.entries(req.body as Record<string, unknown>)) {
    set[`approvalRules.${type}`] = rules;
  }
  // Only affects approvals opened from now on; in-flight ones keep the stages they started with.
  const org = await Organization.findByIdAndUpdate(actor.orgId, { $set: set }, { new: true, runValidators: true }).lean();
  res.json(org);
});

export default router;
