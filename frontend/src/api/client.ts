import axios, { AxiosError } from 'axios';
import { session } from '../lib/session';

export const http = axios.create({ baseURL: import.meta.env.VITE_API_URL ?? '/api' });

http.interceptors.request.use((config) => {
  const token = session.token();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  const org = session.activeOrg();
  if (org) config.headers['X-Org-Id'] = org;
  return config;
});

http.interceptors.response.use(
  (res) => res,
  (error: AxiosError) => {
    if (error.response?.status === 401 && !error.config?.url?.includes('/auth/login')) {
      session.setToken(null);
      window.dispatchEvent(new Event('gw:signed-out'));
    }
    return Promise.reject(error);
  },
);

interface ApiErrorBody {
  error?: { message?: string; details?: unknown };
}

export function errorMessage(err: unknown, fallback = 'Something went wrong'): string {
  if (axios.isAxiosError(err)) {
    if (!err.response) return 'Cannot reach the server. Check your connection.';
    const body = err.response.data as ApiErrorBody;
    const details = body?.error?.details;
    if (Array.isArray(details) && details[0]?.message) {
      return `${body.error?.message}: ${details.map((d: { path: string; message: string }) => `${d.path} ${d.message}`).join(', ')}`;
    }
    return body?.error?.message ?? fallback;
  }
  return err instanceof Error ? err.message : fallback;
}

export function errorStatus(err: unknown) {
  return axios.isAxiosError(err) ? err.response?.status : undefined;
}

export function errorDetails<T = unknown>(err: unknown): T | undefined {
  return axios.isAxiosError(err) ? ((err.response?.data as ApiErrorBody)?.error?.details as T) : undefined;
}

/** Drops empty values so they don't end up as ?status=&q= in the URL. */
export function cleanParams(params: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v !== undefined && v !== null));
}
