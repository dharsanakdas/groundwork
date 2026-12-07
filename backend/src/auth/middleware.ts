import type { Request, RequestHandler } from 'express';
import { badRequest, forbidden, notFound, unauthorized } from '../common/http-error';
import { isObjectId } from '../common/ids';
import { Organization } from '../modules/organizations/organization.model';
import { User } from '../modules/users/user.model';
import { verifyToken } from './jwt';
import { can, type Actor, type AuthUser, type Permission, type Role } from './roles';

export async function loadAuthUser(userId: string): Promise<AuthUser | null> {
  const user = await User.findById(userId).lean();
  if (!user || !user.active) return null;
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role as Role,
    orgId: user.orgId ? String(user.orgId) : null,
    contractorId: user.contractorId ? String(user.contractorId) : null,
  };
}

export const authenticate: RequestHandler = async (req, _res, next) => {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
  if (!token) throw unauthorized();

  let userId: string;
  try {
    userId = verifyToken(token).sub;
  } catch {
    throw unauthorized('Your session has expired, please sign in again');
  }

  const user = await loadAuthUser(userId);
  if (!user) throw unauthorized('This account is no longer active');
  req.auth = user;

  if (user.role === 'super_admin') {
    const requested = req.header('x-org-id');
    if (requested) {
      if (!isObjectId(requested) || !(await Organization.exists({ _id: requested }))) {
        throw notFound('Organization not found');
      }
      req.orgId = requested;
    }
  } else if (user.orgId) {
    req.orgId = user.orgId;
  }

  next();
};

export const allow =
  (...permissions: Permission[]): RequestHandler =>
  (req, _res, next) => {
    if (!req.auth) throw unauthorized();
    if (!permissions.every((p) => can(req.auth!.role, p))) throw forbidden();
    next();
  };

export const onlyRoles =
  (...roles: Role[]): RequestHandler =>
  (req, _res, next) => {
    if (!req.auth) throw unauthorized();
    if (!roles.includes(req.auth.role)) throw forbidden();
    next();
  };

/** The current user scoped to the organization of this request. */
export function actorOf(req: Request): Actor {
  if (!req.auth) throw unauthorized();
  if (!req.orgId) throw badRequest('Pick an organization first (X-Org-Id header)');
  return { ...req.auth, orgId: req.orgId };
}
