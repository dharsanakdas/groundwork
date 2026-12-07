import { cleanParams, http } from '../../api/client';
import type { Approval, Page } from '../../types';

export const approvalsApi = {
  list: async (params: Record<string, unknown>) =>
    (await http.get<Page<Approval>>('/approvals', { params: cleanParams(params) })).data,
  approve: async (id: string, comment?: string) => (await http.post<Approval>(`/approvals/${id}/approve`, { comment })).data,
  reject: async (id: string, comment: string) => (await http.post<Approval>(`/approvals/${id}/reject`, { comment })).data,
};

export const TYPE_LABEL: Record<Approval['type'], string> = {
  material_request: 'Material request',
  invoice: 'Contractor invoice',
  milestone: 'Milestone sign-off',
};
