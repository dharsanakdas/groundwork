export const ROLES = ['super_admin', 'org_admin', 'project_manager', 'site_engineer', 'contractor'] as const;
export type Role = (typeof ROLES)[number];
export const TENANT_ROLES = ROLES.filter((r) => r !== 'super_admin');

export const ROLE_LABELS: Record<Role, string> = {
  super_admin: 'Super Admin',
  org_admin: 'Organization Admin',
  project_manager: 'Project Manager',
  site_engineer: 'Site Engineer',
  contractor: 'Contractor',
};

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  orgId: string | null;
  contractorId: string | null;
}

/** An authenticated user resolved against the organization the request is about. */
export type Actor = Omit<AuthUser, 'orgId'> & { orgId: string };

const STAFF: Role[] = ['org_admin', 'project_manager', 'site_engineer'];
const MANAGERS: Role[] = ['org_admin', 'project_manager'];

/**
 * Coarse, role-level permissions. These are checked at the route. Row-level rules
 * (is this engineer on the project? is this the contractor's own invoice?) live in the services.
 * super_admin passes every check here, but approval stages still require the exact role.
 */
const matrix = {
  'org:manage': [],
  'org:configure': ['org_admin'],
  'users:read': STAFF,
  'users:manage': ['org_admin'],

  'project:read': [...STAFF, 'contractor'],
  'project:create': MANAGERS,
  'project:update': MANAGERS,
  'milestone:manage': MANAGERS,
  'milestone:submit': ['project_manager', 'site_engineer'],

  'task:read': [...STAFF, 'contractor'],
  'task:create': STAFF,
  'task:update': [...STAFF, 'contractor'],
  'task:delete': MANAGERS,
  'task:comment': [...STAFF, 'contractor'],

  'contractor:read': STAFF,
  'contractor:manage': MANAGERS,
  'assignment:read': [...STAFF, 'contractor'],
  'assignment:manage': MANAGERS,
  'progress:submit': ['contractor'],
  'invoice:read': [...MANAGERS, 'contractor'],
  'invoice:submit': ['contractor'],
  'invoice:pay': ['org_admin'],

  'material:read': STAFF,
  'material:manage': MANAGERS,
  'material:request': ['project_manager', 'site_engineer'],
  'material:consume': ['project_manager', 'site_engineer'],

  'approval:read': STAFF,
  'approval:decide': MANAGERS,

  'expense:read': MANAGERS,
  'expense:create': MANAGERS,

  'document:read': [...STAFF, 'contractor'],
  'document:upload': [...STAFF, 'contractor'],
  'document:delete': MANAGERS,

  'dashboard:read': STAFF, // contractors get their own "My work" view instead of org figures
  'activity:read': [...STAFF, 'contractor'],
} satisfies Record<string, Role[]>;

export type Permission = keyof typeof matrix;

export function can(role: Role, permission: Permission): boolean {
  if (role === 'super_admin') return true;
  return (matrix[permission] as Role[]).includes(role);
}

export function permissionsFor(role: Role): Permission[] {
  return (Object.keys(matrix) as Permission[]).filter((p) => can(role, p));
}
