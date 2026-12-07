import { useQuery } from '@tanstack/react-query';
import { cleanParams, http } from '../../api/client';
import type { Milestone, ProjectStatus } from '../../types';

export interface DashboardData {
  totals: {
    projects: number;
    activeSites: number;
    contractors: number;
    pendingTasks: number;
    delayedMilestones: number;
    materialRequests: number;
    pendingApprovals: number;
    estimatedBudget: number;
    actualExpenses: number;
    overallProgress: number;
    overBudgetProjects: number;
  };
  taskStatus: { status: string; count: number }[];
  expensesByMonth: { month: string; amount: number }[];
  expensesByCategory: { category: string; amount: number }[];
  projects: {
    _id: string;
    name: string;
    code: string;
    status: ProjectStatus;
    budget: number;
    spent: number;
    utilization: number;
    overBudget: boolean;
    progress: number;
    overdueTasks: number;
    expectedEndDate: string;
  }[];
  upcomingMilestones: Milestone[];
}

export function useDashboard(projectId: string) {
  return useQuery({
    queryKey: ['dashboard', projectId],
    queryFn: async () => (await http.get<DashboardData>('/dashboard', { params: cleanParams({ projectId }) })).data,
  });
}
