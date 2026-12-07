import type { AuthUser } from '../auth/roles';

declare global {
  namespace Express {
    interface Request {
      auth?: AuthUser;
      /** The organization this request operates on. Super admins pick it via the X-Org-Id header. */
      orgId?: string;
    }
  }
}

export {};
