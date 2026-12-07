import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import type { Role } from '../types';
import { useAuth, useOrgId } from './AuthProvider';

export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <div className="boot">Loading Groundwork…</div>;
  if (!user) return <Navigate to="/login" state={{ from: location.pathname + location.search }} replace />;
  return <>{children}</>;
}

/** Route-level guard. The API enforces the same rules; this only keeps people out of dead ends. */
export function RoleGate({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { user } = useAuth();
  const orgId = useOrgId();
  if (!user || !roles.includes(user.role)) return <Navigate to="/" replace />;
  if (user.role === 'super_admin' && !orgId) return <Navigate to="/admin/organizations" replace />;
  return <>{children}</>;
}
