import { cleanParams, http } from '../../api/client';
import type { Expense, Page } from '../../types';

export interface ProjectBudgetData {
  budget: number;
  spent: number;
  committed: number;
  remaining: number;
  projected: number;
  utilization: number;
  overBudget: boolean;
  atRisk: boolean;
  contractorPaid: number;
  byCategory: { category: string; amount: number }[];
}

export const budgetApi = {
  project: async (projectId: string) => (await http.get<ProjectBudgetData>(`/dashboard/budget/${projectId}`)).data,
  expenses: async (params: Record<string, unknown>) =>
    (await http.get<Page<Expense>>('/expenses', { params: cleanParams(params) })).data,
  addExpense: async (body: { projectId: string; category: string; amount: number; description: string; incurredOn?: string }) =>
    (await http.post<Expense>('/expenses', body)).data,
};
