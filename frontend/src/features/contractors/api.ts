import { cleanParams, http } from '../../api/client';
import type { Assignment, Contractor, ContractorProfile, Invoice, Page } from '../../types';

export const TRADES = ['civil', 'electrical', 'plumbing', 'hvac', 'steel', 'carpentry', 'painting', 'masonry', 'landscaping'];

export const contractorsApi = {
  list: async (params: Record<string, unknown>) =>
    (await http.get<Page<Contractor>>('/contractors', { params: cleanParams(params) })).data,
  get: async (id: string) => (await http.get<ContractorProfile>(`/contractors/${id}`)).data,
  me: async () => (await http.get<ContractorProfile>('/contractors/me')).data,
  create: async (body: Record<string, unknown>) => (await http.post<Contractor>('/contractors', body)).data,
  update: async (id: string, body: Record<string, unknown>) => (await http.patch<Contractor>(`/contractors/${id}`, body)).data,

  assignments: async (params: Record<string, unknown>) =>
    (await http.get<Page<Assignment>>('/assignments', { params: cleanParams(params) })).data,
  assign: async (body: Record<string, unknown>) => (await http.post<Assignment>('/assignments', body)).data,
  updateAssignment: async (id: string, body: Record<string, unknown>) => (await http.patch<Assignment>(`/assignments/${id}`, body)).data,
  reportProgress: async (id: string, percent: number, note: string) =>
    (await http.post<Assignment>(`/assignments/${id}/progress`, { percent, note })).data,

  invoices: async (params: Record<string, unknown>) =>
    (await http.get<Page<Invoice>>('/invoices', { params: cleanParams(params) })).data,
  submitInvoice: async (body: { assignmentId: string; number: string; amount: number; description?: string }) =>
    (await http.post<Invoice>('/invoices', body)).data,
  pay: async (id: string) => (await http.post<Invoice>(`/invoices/${id}/pay`)).data,
};
