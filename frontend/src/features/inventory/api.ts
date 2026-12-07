import { cleanParams, http } from '../../api/client';
import type { Material, MaterialRequest, Page, StockMovement } from '../../types';

export const MATERIAL_CATEGORIES = ['cement', 'steel', 'aggregate', 'bricks', 'timber', 'electrical', 'plumbing', 'finishing', 'safety'];

export const inventoryApi = {
  materials: async (params: Record<string, unknown>) =>
    (await http.get<Page<Material>>('/materials', { params: cleanParams(params) })).data,
  createMaterial: async (body: Record<string, unknown>) => (await http.post<Material>('/materials', body)).data,
  adjust: async (id: string, delta: number, reason: string) =>
    (await http.post<Material>(`/materials/${id}/adjust`, { delta, reason })).data,
  movements: async (id: string, page = 1) =>
    (await http.get<Page<StockMovement>>(`/materials/${id}/movements`, { params: { page, limit: 15 } })).data,

  requests: async (params: Record<string, unknown>) =>
    (await http.get<Page<MaterialRequest>>('/material-requests', { params: cleanParams(params) })).data,
  request: async (body: { projectId: string; materialId: string; quantity: number; neededBy?: string; note?: string; clientRequestId: string }) =>
    (await http.post<MaterialRequest>('/material-requests', body)).data,
  cancel: async (id: string) => (await http.post<MaterialRequest>(`/material-requests/${id}/cancel`)).data,
  consume: async (id: string, quantity: number) =>
    (await http.post<MaterialRequest>(`/material-requests/${id}/consume`, { quantity })).data,
};
