import { cleanParams, http } from '../../api/client';
import type { DocumentItem, Page } from '../../types';

export const DOCUMENT_CATEGORIES = ['blueprint', 'photo', 'invoice', 'contract', 'report', 'other'];
export const ACCEPT = '.pdf,.png,.jpg,.jpeg,.webp,.docx,.xlsx,.dwg';
export const MAX_MB = 10;

export const documentsApi = {
  list: async (params: Record<string, unknown>) =>
    (await http.get<Page<DocumentItem>>('/documents', { params: cleanParams(params) })).data,

  upload: async (input: {
    file: File;
    projectId: string;
    category: string;
    title?: string;
    taskId?: string;
    sharedWithContractors?: boolean;
    onProgress?: (pct: number) => void;
  }) => {
    const form = new FormData();
    form.append('projectId', input.projectId);
    form.append('category', input.category);
    if (input.title) form.append('title', input.title);
    if (input.taskId) form.append('taskId', input.taskId);
    form.append('sharedWithContractors', String(!!input.sharedWithContractors));
    form.append('file', input.file); // file last, so the text fields are parsed first
    const res = await http.post<DocumentItem>('/documents', form, {
      onUploadProgress: (e) => e.total && input.onProgress?.(Math.round((e.loaded / e.total) * 100)),
    });
    return res.data;
  },

  remove: async (id: string) => http.delete(`/documents/${id}`),

  /** Downloads go through the API (auth + access checks), so we fetch a blob and hand it to the browser. */
  open: async (doc: DocumentItem) => {
    const inline = doc.mimeType.startsWith('image/') || doc.mimeType === 'application/pdf';
    // open the tab before the await, while we still have the click's user gesture (popup blockers)
    const tab = inline ? window.open('', '_blank') : null;
    let res;
    try {
      res = await http.get<Blob>(`/documents/${doc._id}/download`, { params: { inline: inline ? 1 : undefined }, responseType: 'blob' });
    } catch (err) {
      tab?.close();
      throw err;
    }
    const url = URL.createObjectURL(res.data);
    if (tab) {
      tab.location.href = url;
    } else {
      const a = document.createElement('a');
      a.href = url;
      a.download = doc.originalName;
      a.click();
    }
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  },
};

/** Same checks as the server, done early so people don't wait for a 10 MB upload to be refused. */
export function checkFile(file: File): string | null {
  const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
  if (!ACCEPT.split(',').includes(ext)) return `“${ext}” files aren't accepted. Use PDF, images, DOCX, XLSX or DWG.`;
  if (file.size > MAX_MB * 1024 * 1024) return `File is larger than ${MAX_MB} MB.`;
  return null;
}
