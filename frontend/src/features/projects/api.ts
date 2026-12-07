import { useQuery } from '@tanstack/react-query';
import { cleanParams, http } from '../../api/client';
import type { Milestone, Page, Phase, Project, UserSummary } from '../../types';

export interface ProjectFilters {
  q?: string;
  status?: string;
  sort?: string;
  page?: number;
  limit?: number;
}

export const projectsApi = {
  list: async (filters: ProjectFilters) =>
    (await http.get<Page<Project>>('/projects', { params: cleanParams({ ...filters }) })).data,
  get: async (id: string) => (await http.get<Project>(`/projects/${id}`)).data,
  create: async (body: Record<string, unknown>) => (await http.post<Project>('/projects', body)).data,
  update: async (id: string, body: Record<string, unknown>) => (await http.patch<Project>(`/projects/${id}`, body)).data,
  addPhase: async (id: string, body: Partial<Phase>) => (await http.post<Phase>(`/projects/${id}/phases`, body)).data,
  updatePhase: async (id: string, phaseId: string, body: Partial<Phase>) =>
    (await http.patch<Phase>(`/projects/${id}/phases/${phaseId}`, body)).data,
  addMilestone: async (id: string, body: { title: string; dueDate: string; phaseId?: string }) =>
    (await http.post<Milestone>(`/projects/${id}/milestones`, body)).data,
  submitMilestone: async (milestoneId: string, note?: string) =>
    (await http.post<Milestone>(`/milestones/${milestoneId}/submit`, { note })).data,
};

export function useProject(id: string | undefined) {
  return useQuery({
    queryKey: ['project', id],
    queryFn: () => projectsApi.get(id!),
    enabled: !!id,
  });
}

/** Lightweight list for dropdowns (project filters, request forms). */
export function useProjectOptions() {
  return useQuery({
    queryKey: ['projects', 'options'],
    queryFn: async () => (await projectsApi.list({ limit: 100, sort: 'name' })).data,
    staleTime: 60_000,
  });
}

export function usePeople(role?: string) {
  return useQuery({
    queryKey: ['users', 'options', role ?? 'all'],
    queryFn: async () =>
      (await http.get<Page<UserSummary>>('/users', { params: cleanParams({ role, limit: 100, active: 'true' }) })).data.data,
    staleTime: 60_000,
  });
}
