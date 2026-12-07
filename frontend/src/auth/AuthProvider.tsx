import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { http } from '../api/client';
import { session } from '../lib/session';
import type { CurrentUser, Role } from '../types';

interface AuthState {
  user: CurrentUser | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<CurrentUser>;
  signOut: () => void;
  can: (permission: string) => boolean;
  is: (...roles: Role[]) => boolean;
  /** super admin only: which organization the UI is looking at */
  activeOrg: string | null;
  switchOrg: (orgId: string | null) => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [loading, setLoading] = useState(!!session.token());
  const [activeOrg, setActiveOrg] = useState(session.activeOrg());

  useEffect(() => {
    if (!session.token()) return;
    http
      .get<{ user: CurrentUser }>('/auth/me')
      .then((res) => setUser(res.data.user))
      .catch(() => session.setToken(null))
      .finally(() => setLoading(false));
  }, []);

  const signOut = useCallback(() => {
    session.clear();
    setUser(null);
    setActiveOrg(null);
    queryClient.clear();
  }, [queryClient]);

  // the axios interceptor fires this when the API answers 401
  useEffect(() => {
    const onSignedOut = () => signOut();
    window.addEventListener('gw:signed-out', onSignedOut);
    return () => window.removeEventListener('gw:signed-out', onSignedOut);
  }, [signOut]);

  const signIn = async (email: string, password: string) => {
    const res = await http.post<{ token: string; user: CurrentUser }>('/auth/login', { email, password });
    session.setToken(res.data.token);
    session.setActiveOrg(null);
    setActiveOrg(null);
    queryClient.clear();
    setUser(res.data.user);
    return res.data.user;
  };

  const switchOrg = (orgId: string | null) => {
    session.setActiveOrg(orgId);
    setActiveOrg(orgId);
    queryClient.clear();
  };

  const value: AuthState = {
    user,
    loading,
    signIn,
    signOut,
    can: (permission) => !!user?.permissions.includes(permission),
    is: (...roles) => !!user && roles.includes(user.role),
    activeOrg,
    switchOrg,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

/** The org the current screen is about: the user's own, or the one a super admin picked. */
export function useOrgId() {
  const { user, activeOrg } = useAuth();
  return user?.role === 'super_admin' ? activeOrg : (user?.orgId ?? null);
}
