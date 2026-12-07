import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type FormEvent } from 'react';
import { errorMessage } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { useToast } from '../../components/Toasts';
import { label } from '../../lib/format';
import { ACCEPT, checkFile, DOCUMENT_CATEGORIES, documentsApi } from './api';

interface Props {
  projectId: string;
  taskId?: string;
  defaultCategory?: string;
  compact?: boolean;
  onUploaded?: () => void;
}

export function UploadForm({ projectId, taskId, defaultCategory = 'photo', compact, onUploaded }: Props) {
  const { is } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [category, setCategory] = useState(defaultCategory);
  const [title, setTitle] = useState('');
  const [shared, setShared] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');

  // contractors can only send photos, invoices and reports
  const categories = is('contractor') ? ['photo', 'invoice', 'report'] : DOCUMENT_CATEGORIES;

  const upload = useMutation({
    mutationFn: () =>
      documentsApi.upload({ file: file!, projectId, taskId, category, title, sharedWithContractors: shared, onProgress: setProgress }),
    onSuccess: (doc) => {
      toast.success('Uploaded', doc.title);
      setFile(null);
      setTitle('');
      setProgress(0);
      if (input.current) input.current.value = '';
      queryClient.invalidateQueries({ queryKey: ['documents'] });
      if (taskId) queryClient.invalidateQueries({ queryKey: ['task', taskId] });
      onUploaded?.();
    },
    onError: (err) => {
      setProgress(0);
      setError(errorMessage(err, 'Upload failed'));
    },
  });

  const pick = (f: File | null) => {
    setError('');
    if (f) {
      const problem = checkFile(f);
      if (problem) {
        setError(problem);
        setFile(null);
        return;
      }
    }
    setFile(f);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (file) upload.mutate();
  };

  return (
    <form className={`upload${compact ? ' upload--compact' : ''}`} onSubmit={submit}>
      <input ref={input} type="file" accept={ACCEPT} onChange={(e) => pick(e.target.files?.[0] ?? null)} aria-label="Choose file" />
      {!compact && (
        <input placeholder="Title (optional)" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} />
      )}
      <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category">
        {categories.map((c) => (
          <option key={c} value={c}>
            {label(c)}
          </option>
        ))}
      </select>
      {!is('contractor') && !compact && (
        <label className="check">
          <input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} /> Visible to contractors
        </label>
      )}
      <button className="btn btn--sm btn--primary" disabled={!file || upload.isPending}>
        {upload.isPending ? `Uploading ${progress}%` : 'Upload'}
      </button>
      {error && <p className="form-error">{error}</p>}
    </form>
  );
}
