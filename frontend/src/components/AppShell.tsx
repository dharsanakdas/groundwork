import { NavLink, Outlet } from 'react-router-dom';
import { useAuth, useOrgId } from '../auth/AuthProvider';
import { OrgSwitcher } from '../features/admin/OrgSwitcher';
import { NotificationBell } from '../features/notifications/NotificationBell';
import { ROLE_NAMES } from '../lib/format';
import { useRealtime, type ConnectionState } from '../realtime/RealtimeProvider';
import type { Role } from '../types';
import { Avatar } from './ui';

interface NavItem {
  to: string;
  label: string;
  roles: Role[];
  end?: boolean;
}

const STAFF: Role[] = ['super_admin', 'org_admin', 'project_manager', 'site_engineer'];
const MANAGERS: Role[] = ['super_admin', 'org_admin', 'project_manager'];

const NAV: { section: string; items: NavItem[] }[] = [
  {
    section: 'Overview',
    items: [
      { to: '/', label: 'Dashboard', roles: STAFF, end: true },
      { to: '/my-work', label: 'My work', roles: ['contractor'] },
      { to: '/projects', label: 'Projects', roles: [...STAFF, 'contractor'] },
      { to: '/tasks', label: 'Tasks', roles: [...STAFF, 'contractor'] },
    ],
  },
  {
    section: 'Operations',
    items: [
      { to: '/approvals', label: 'Approvals', roles: STAFF },
      { to: '/inventory', label: 'Inventory', roles: STAFF, end: true },
      { to: '/inventory/requests', label: 'Material requests', roles: STAFF },
      { to: '/contractors', label: 'Contractors', roles: STAFF },
      { to: '/budget', label: 'Budget', roles: MANAGERS },
    ],
  },
  {
    section: 'Admin',
    items: [
      { to: '/admin/users', label: 'People', roles: ['super_admin', 'org_admin'] },
      { to: '/admin/settings', label: 'Approval rules', roles: ['super_admin', 'org_admin'] },
      { to: '/admin/organizations', label: 'Organizations', roles: ['super_admin'] },
    ],
  },
];

const CONNECTION_TEXT: Record<ConnectionState, string> = {
  online: 'Live',
  connecting: 'Connecting',
  reconnecting: 'Reconnecting…',
  offline: 'Offline',
};

export function AppShell() {
  const { user, signOut } = useAuth();
  const orgId = useOrgId();
  const { status } = useRealtime();
  if (!user) return null;

  // a super admin without a selected org only gets the organizations page
  const needsOrg = user.role === 'super_admin' && !orgId;

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand__mark" aria-hidden>
            ▲
          </span>
          Groundwork
        </div>
        <div className="sidebar__org">{user.organization?.name ?? 'Platform'}</div>
        <nav>
          {NAV.map((group) => {
            const items = group.items.filter(
              (i) => i.roles.includes(user.role) && (!needsOrg || i.to === '/admin/organizations'),
            );
            if (!items.length) return null;
            return (
              <div key={group.section} className="nav-group">
                <p className="nav-group__title">{group.section}</p>
                {items.map((item) => (
                  <NavLink key={item.to} to={item.to} end={item.end} className="nav-link">
                    {item.label}
                  </NavLink>
                ))}
              </div>
            );
          })}
        </nav>
      </aside>

      <div className="main">
        <header className="topbar">
          <div className="topbar__left">
            {user.role === 'super_admin' && <OrgSwitcher />}
            {orgId && (
              <span className={`conn conn--${status}`} title="Real-time connection">
                <span className="conn__dot" />
                {CONNECTION_TEXT[status]}
              </span>
            )}
          </div>
          <div className="topbar__right">
            {orgId && <NotificationBell />}
            <div className="me">
              <Avatar name={user.name} size="sm" />
              <div className="me__text">
                <span>{user.name}</span>
                <small>{ROLE_NAMES[user.role]}</small>
              </div>
            </div>
            <button className="btn btn--ghost btn--sm" onClick={signOut}>
              Sign out
            </button>
          </div>
        </header>
        {status === 'reconnecting' && (
          <div className="banner banner--warn">Connection lost. Changes from others will appear once we're back online.</div>
        )}
        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
