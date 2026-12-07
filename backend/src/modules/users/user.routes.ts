import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { z } from 'zod';
import { actorOf, allow } from '../../auth/middleware';
import { TENANT_ROLES } from '../../auth/roles';
import { badRequest, notFound } from '../../common/http-error';
import { objectId } from '../../common/ids';
import { findPage, listQuery, searchRegex, sortSpec } from '../../common/list-query';
import { validate } from '../../common/validate';
import { User } from './user.model';

const router = Router();

const tenantRole = z.enum(TENANT_ROLES as unknown as [string, ...string[]]);

const query = listQuery.extend({
  role: tenantRole.optional(),
  active: z.enum(['true', 'false']).optional(),
});

router.get('/', allow('users:read'), async (req, res) => {
  const actor = actorOf(req);
  const q = query.parse(req.query);
  const filter: Record<string, unknown> = { orgId: actor.orgId };
  if (q.role) filter.role = q.role;
  if (q.active) filter.active = q.active === 'true';
  const rx = searchRegex(q.q);
  if (rx) filter.$or = [{ name: rx }, { email: rx }, { title: rx }];

  res.json(
    await findPage(User, filter, {
      page: q.page,
      limit: q.limit,
      sort: sortSpec(q.sort, ['name', 'role', 'createdAt', 'lastLoginAt'], 'name'),
    }),
  );
});

const createBody = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email(),
  password: z.string().min(8),
  role: tenantRole.refine((r) => r !== 'contractor', 'Create contractor logins from the contractor profile'),
  title: z.string().trim().max(80).optional(),
  phone: z.string().trim().max(20).optional(),
});

router.post('/', allow('users:manage'), validate(createBody), async (req, res) => {
  const actor = actorOf(req);
  const { password, ...body } = req.body as z.infer<typeof createBody>;
  const user = await User.create({ ...body, orgId: actor.orgId, passwordHash: await bcrypt.hash(password, 10) });
  const { passwordHash: _omit, ...safe } = user.toObject();
  res.status(201).json(safe);
});

const updateBody = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  role: tenantRole.optional(),
  title: z.string().trim().max(80).optional(),
  phone: z.string().trim().max(20).optional(),
  active: z.boolean().optional(),
});

router.patch('/:id', allow('users:manage'), validate(updateBody), async (req, res) => {
  const actor = actorOf(req);
  const id = objectId.parse(req.params.id);
  const body = req.body as z.infer<typeof updateBody>;

  if (id === actor.id && (body.active === false || (body.role && body.role !== actor.role))) {
    throw badRequest("You can't deactivate or change the role of your own account");
  }
  const target = await User.findOne({ _id: id, orgId: actor.orgId });
  if (!target) throw notFound('User not found');
  if (body.role && (target.role === 'contractor') !== (body.role === 'contractor')) {
    throw badRequest('Contractor accounts are tied to a contractor profile and keep that role');
  }

  target.set(body);
  await target.save();
  res.json(target.toObject());
});

export default router;
