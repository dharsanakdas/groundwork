export type Role = 'super_admin' | 'org_admin' | 'project_manager' | 'site_engineer' | 'contractor';

export interface Page<T> {
  data: T[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

/** A populated reference: the API returns either an id or a small object. */
export type Ref<T = { name: string }> = string | ({ _id: string } & T);

export interface CurrentUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  title?: string;
  orgId: string | null;
  organization: { id: string; name: string; slug: string; currency: string } | null;
  contractorId: string | null;
  permissions: string[];
}

export interface UserSummary {
  _id: string;
  name: string;
  email: string;
  role: Role;
  title?: string;
  phone?: string;
  active: boolean;
  lastLoginAt?: string;
}

export interface Phase {
  _id: string;
  name: string;
  order: number;
  startDate?: string;
  endDate?: string;
  status: 'not_started' | 'in_progress' | 'completed';
}

export type ProjectStatus = 'planning' | 'active' | 'on_hold' | 'completed' | 'cancelled';

export interface Milestone {
  _id: string;
  projectId: Ref<{ name: string; code: string }>;
  phaseId?: string;
  title: string;
  dueDate: string;
  status: 'open' | 'submitted' | 'approved' | 'rejected';
  completedAt?: string;
  delayed?: boolean;
}

export interface Project {
  _id: string;
  code: string;
  name: string;
  description: string;
  location?: { address?: string; city?: string };
  budget: number;
  startDate: string;
  expectedEndDate: string;
  status: ProjectStatus;
  managerId: Ref<{ name: string; email?: string; title?: string }>;
  team: Ref<{ name: string; email?: string; role?: Role; title?: string }>[];
  phases: Phase[];
  progress: number;
  tasksTotal: number;
  tasksDone: number;
  overdueTasks: number;
  spent: number;
  overBudget: boolean;
  milestones?: Milestone[];
  canManage?: boolean;
}

export type TaskStatus = 'todo' | 'in_progress' | 'review' | 'done';
export type Priority = 'low' | 'medium' | 'high' | 'critical';

export interface Task {
  _id: string;
  projectId: Ref<{ name: string; code: string }>;
  phaseId?: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: Priority;
  assigneeId: Ref<{ name: string; role?: Role }> | null;
  dueDate?: string | null;
  dependsOn: Ref<{ title: string; status: TaskStatus }>[];
  order: number;
  recurrence: 'none' | 'daily' | 'weekly' | 'monthly';
  completedAt?: string | null;
  version: number;
  updatedAt: string;
  createdAt: string;
}

export interface TaskDetail extends Task {
  createdBy?: Ref;
  attachments: DocumentItem[];
  dependents: { _id: string; title: string; status: TaskStatus }[];
}

export interface Comment {
  _id: string;
  taskId: string;
  authorId: Ref<{ name: string; role: Role }>;
  body: string;
  createdAt: string;
  pending?: boolean;
}

export interface Contractor {
  _id: string;
  companyName: string;
  contactName: string;
  email: string;
  phone?: string;
  trade: string;
  licenseNo?: string;
  rating: number;
  status: 'active' | 'inactive';
  userId?: Ref<{ name: string; email: string; lastLoginAt?: string }> | null;
  activeAssignments?: number;
  totalAgreed?: number;
}

export interface Assignment {
  _id: string;
  projectId: Ref<{ name: string; code: string; status?: ProjectStatus }>;
  contractorId: Ref<{ companyName: string; trade: string }>;
  title: string;
  scope: string;
  agreedCost: number;
  startDate?: string;
  endDate?: string;
  status: 'active' | 'completed' | 'cancelled';
  progress: number;
  progressUpdates: { _id: string; percent: number; note: string; createdAt: string }[];
}

export interface Invoice {
  _id: string;
  projectId: Ref<{ name: string; code: string }>;
  contractorId: Ref<{ companyName: string }>;
  assignmentId: Ref<{ title: string; agreedCost: number }>;
  number: string;
  amount: number;
  description: string;
  status: 'pending' | 'approved' | 'rejected' | 'paid';
  createdAt: string;
  paidAt?: string;
}

export interface ContractorProfile extends Contractor {
  assignments: Assignment[];
  invoices: Invoice[];
  totals: { agreed: number; invoiced: number; approved: number; paid: number };
}

export interface Material {
  _id: string;
  sku: string;
  name: string;
  category: string;
  unit: string;
  unitCost: number;
  quantity: number;
  reserved: number;
  available: number;
  reorderLevel: number;
  updatedAt: string;
}

export interface StockMovement {
  _id: string;
  type: 'receipt' | 'adjustment' | 'reservation' | 'release' | 'consumption';
  quantity: number;
  quantityAfter?: number;
  reservedAfter?: number;
  reason: string;
  actorId?: Ref;
  projectId?: Ref<{ name: string; code: string }>;
  createdAt: string;
}

export interface MaterialRequest {
  _id: string;
  projectId: Ref<{ name: string; code: string }>;
  materialId: Ref<{ name: string; unit: string; sku: string }>;
  quantity: number;
  consumed: number;
  unitCost: number;
  neededBy?: string;
  note: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled' | 'fulfilled';
  requestedBy: Ref;
  createdAt: string;
}

export interface ApprovalStage {
  role: Role;
  status: 'waiting' | 'pending' | 'approved' | 'rejected';
  reviewerName?: string;
  comment?: string;
  decidedAt?: string;
}

export interface Approval {
  _id: string;
  projectId: Ref<{ name: string; code: string }>;
  type: 'material_request' | 'invoice' | 'milestone';
  resourceId: string;
  title: string;
  amount: number;
  requestedBy: Ref<{ name: string; role: Role }>;
  stages: ApprovalStage[];
  currentStage: number;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  history: { action: string; actorName: string; role: Role; stage: number; comment?: string; at: string }[];
  createdAt: string;
}

export interface Expense {
  _id: string;
  projectId: Ref<{ name: string; code: string }>;
  category: string;
  amount: number;
  description: string;
  incurredOn: string;
  sourceType: 'manual' | 'invoice' | 'material_request';
  createdBy?: Ref;
}

export interface DocumentItem {
  _id: string;
  projectId: Ref<{ name: string; code: string }>;
  taskId?: string | null;
  category: string;
  title: string;
  originalName: string;
  mimeType: string;
  size: number;
  uploadedBy: Ref<{ name: string; role?: Role }>;
  sharedWithContractors: boolean;
  createdAt: string;
}

export interface Notification {
  _id: string;
  type: string;
  title: string;
  body: string;
  link: string;
  readAt: string | null;
  createdAt: string;
}

export interface ActivityEntry {
  _id: string;
  projectId: string | null;
  actorName: string;
  actorRole?: Role;
  action: string;
  resourceType: string;
  resourceId: string;
  summary: string;
  createdAt: string;
}

export interface Organization {
  _id: string;
  name: string;
  slug: string;
  city?: string;
  users?: number;
  projects?: number;
  approvalRules: Record<string, { role: Role; minAmount: number }[]>;
  createdAt: string;
}
