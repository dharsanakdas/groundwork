import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth, useOrgId } from './auth/AuthProvider';
import { LoginPage } from './auth/LoginPage';
import { RequireAuth, RoleGate } from './auth/RequireAuth';
import { AppShell } from './components/AppShell';
import { ApprovalRulesPage } from './features/admin/ApprovalRulesPage';
import { OrganizationsPage } from './features/admin/OrganizationsPage';
import { UsersPage } from './features/admin/UsersPage';
import { ApprovalsPage } from './features/approvals/ApprovalsPage';
import { BudgetPage } from './features/budget/BudgetPage';
import { ContractorDetailPage } from './features/contractors/ContractorDetailPage';
import { ContractorsPage } from './features/contractors/ContractorsPage';
import { DashboardPage } from './features/dashboard/DashboardPage';
import { InventoryPage } from './features/inventory/InventoryPage';
import { MaterialRequestsPage } from './features/inventory/MaterialRequestsPage';
import { MyWorkPage } from './features/mywork/MyWorkPage';
import { ProjectDetailPage } from './features/projects/ProjectDetailPage';
import { ProjectsPage } from './features/projects/ProjectsPage';
import { TasksPage } from './features/tasks/TasksPage';
import type { Role } from './types';

const STAFF: Role[] = ['super_admin', 'org_admin', 'project_manager', 'site_engineer'];
const EVERYONE: Role[] = [...STAFF, 'contractor'];
const MANAGERS: Role[] = ['super_admin', 'org_admin', 'project_manager'];
const ADMINS: Role[] = ['super_admin', 'org_admin'];

function Home() {
  const { user } = useAuth();
  const orgId = useOrgId();
  if (user?.role === 'contractor') return <Navigate to="/my-work" replace />;
  if (user?.role === 'super_admin' && !orgId) return <Navigate to="/admin/organizations" replace />;
  return <DashboardPage />;
}

const gate = (roles: Role[], element: JSX.Element) => <RoleGate roles={roles}>{element}</RoleGate>;

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        element={
          <RequireAuth>
            <AppShell />
          </RequireAuth>
        }
      >
        <Route index element={<Home />} />
        <Route path="my-work" element={gate(['contractor'], <MyWorkPage />)} />
        <Route path="projects" element={gate(EVERYONE, <ProjectsPage />)} />
        <Route path="projects/:projectId" element={gate(EVERYONE, <ProjectDetailPage />)} />
        <Route path="tasks" element={gate(EVERYONE, <TasksPage />)} />
        <Route path="approvals" element={gate(STAFF, <ApprovalsPage />)} />
        <Route path="inventory" element={gate(STAFF, <InventoryPage />)} />
        <Route path="inventory/requests" element={gate(STAFF, <MaterialRequestsPage />)} />
        <Route path="contractors" element={gate(STAFF, <ContractorsPage />)} />
        <Route path="contractors/:contractorId" element={gate(STAFF, <ContractorDetailPage />)} />
        <Route path="budget" element={gate(MANAGERS, <BudgetPage />)} />
        <Route path="admin/users" element={gate(ADMINS, <UsersPage />)} />
        <Route path="admin/settings" element={gate(ADMINS, <ApprovalRulesPage />)} />
        <Route path="admin/organizations" element={<OrganizationsGate />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

// the one page a super admin can use without picking an organization first
function OrganizationsGate() {
  const { user } = useAuth();
  return user?.role === 'super_admin' ? <OrganizationsPage /> : <Navigate to="/" replace />;
}
