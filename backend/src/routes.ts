import { Router } from 'express';
import { authenticate } from './auth/middleware';
import activityRoutes from './modules/activity/activity.routes';
import approvalRoutes from './modules/approvals/approval.routes';
import authRoutes from './modules/auth/auth.routes';
import assignmentRoutes from './modules/contractors/assignment.routes';
import contractorRoutes from './modules/contractors/contractor.routes';
import invoiceRoutes from './modules/contractors/invoice.routes';
import dashboardRoutes from './modules/dashboard/dashboard.routes';
import documentRoutes from './modules/documents/document.routes';
import expenseRoutes from './modules/expenses/expense.routes';
import { materialRoutes, requestRoutes } from './modules/inventory/inventory.routes';
import notificationRoutes from './modules/notifications/notification.routes';
import organizationRoutes from './modules/organizations/organization.routes';
import { milestoneRoutes, projectRoutes } from './modules/projects/project.routes';
import taskRoutes from './modules/tasks/task.routes';
import userRoutes from './modules/users/user.routes';

export const api = Router();

api.use('/auth', authRoutes);

// everything below needs a signed-in user
api.use(authenticate);
api.use('/organizations', organizationRoutes);
api.use('/users', userRoutes);
api.use('/dashboard', dashboardRoutes);
api.use('/projects', projectRoutes);
api.use('/milestones', milestoneRoutes);
api.use('/tasks', taskRoutes);
api.use('/contractors', contractorRoutes);
api.use('/assignments', assignmentRoutes);
api.use('/invoices', invoiceRoutes);
api.use('/materials', materialRoutes);
api.use('/material-requests', requestRoutes);
api.use('/approvals', approvalRoutes);
api.use('/expenses', expenseRoutes);
api.use('/documents', documentRoutes);
api.use('/notifications', notificationRoutes);
api.use('/activity', activityRoutes);
