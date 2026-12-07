import bcrypt from 'bcryptjs';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { signToken } from '../../auth/jwt';
import { authenticate } from '../../auth/middleware';
import { permissionsFor, type Role } from '../../auth/roles';
import { env } from '../../config/env';
import { unauthorized } from '../../common/http-error';
import { validate } from '../../common/validate';
import { Organization } from '../organizations/organization.model';
import { User } from '../users/user.model';

const router = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: () => env.NODE_ENV === 'test',
  message: { error: { message: 'Too many sign-in attempts, try again in a few minutes' } },
});

const loginBody = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

async function profile(userId: string) {
  const user = await User.findById(userId).lean();
  if (!user) throw unauthorized();
  const org = user.orgId ? await Organization.findById(user.orgId).select('name slug currency').lean() : null;
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    title: user.title,
    orgId: user.orgId ? String(user.orgId) : null,
    organization: org ? { id: String(org._id), name: org.name, slug: org.slug, currency: org.currency } : null,
    contractorId: user.contractorId ? String(user.contractorId) : null,
    permissions: permissionsFor(user.role as Role),
  };
}

router.post('/login', loginLimiter, validate(loginBody), async (req, res) => {
  const { email, password } = req.body as z.infer<typeof loginBody>;
  const user = await User.findOne({ email: email.toLowerCase() }).select('+passwordHash');

  // same message for "no such user" and "wrong password"
  const valid = user && user.active && (await bcrypt.compare(password, user.passwordHash));
  if (!user || !valid) throw unauthorized('Email or password is incorrect');

  user.lastLoginAt = new Date();
  await user.save();

  res.json({ token: signToken(user.id), user: await profile(user.id) });
});

router.get('/me', authenticate, async (req, res) => {
  res.json({ user: await profile(req.auth!.id) });
});

export default router;
