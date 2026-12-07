import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { errorMessage } from '../../api/client';
import { Pagination } from '../../components/DataTable';
import { useToast } from '../../components/Toasts';
import { Badge, Empty, Loading } from '../../components/ui';
import { date, fileSize, label, refName } from '../../lib/format';
import type { DocumentItem } from '../../types';
import { DOCUMENT_CATEGORIES, documentsApi } from './api';
import { UploadForm } from './UploadForm';

const extOf = (name: string) => name.slice(name.lastIndexOf('.') + 1).toUpperCase().slice(0, 4);

export function DocumentsPanel({ projectId, canDelete }: { projectId: string; canDelete: boolean }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [category, setCategory] = useState('');
  const [page, setPage] = useState(1);

  const { data, isLoading } = useQuery({
    queryKey: ['documents', projectId, category, page],
    queryFn: () => documentsApi.list({ projectId, category, page, limit: 15 }),
    placeholderData: keepPreviousData,
  });

  const remove = useMutation({
    mutationFn: (doc: DocumentItem) => documentsApi.remove(doc._id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['documents'] }),
    onError: (err) => toast.error("Couldn't delete", errorMessage(err)),
  });

  return (
    <div className="stack">
      <section className="card">
        <h3>Upload</h3>
        <p className="muted small">PDF, images, DOCX, XLSX or DWG up to 10 MB. Files are checked by content, not just extension.</p>
        <UploadForm projectId={projectId} defaultCategory="blueprint" />
      </section>

      <div className="segmented" role="tablist">
        {['', ...DOCUMENT_CATEGORIES].map((c) => (
          <button
            key={c || 'all'}
            className={category === c ? 'is-active' : undefined}
            onClick={() => {
              setCategory(c);
              setPage(1);
            }}
          >
            {c ? label(c) : 'All'}
          </button>
        ))}
      </div>

      {isLoading && <Loading />}
      {data && data.data.length === 0 && <Empty title="No documents here yet" />}
      {data && data.data.length > 0 && (
        <>
          <ul className="doc-grid">
            {data.data.map((doc) => (
              <li key={doc._id} className="doc">
                <span className={`doc__icon doc__icon--${doc.category}`} aria-hidden>
                  {extOf(doc.originalName)}
                </span>
                <div className="doc__body">
                  <button className="link doc__title" onClick={() => documentsApi.open(doc).catch((e) => toast.error('Download failed', errorMessage(e)))}>
                    {doc.title}
                  </button>
                  <span className="muted small">
                    {doc.originalName} · {fileSize(doc.size)}
                  </span>
                  <span className="muted small">
                    {refName(doc.uploadedBy)} · {date(doc.createdAt)}
                  </span>
                </div>
                <div className="doc__side">
                  <Badge value="open" text={label(doc.category)} />
                  {doc.sharedWithContractors && <small className="muted">shared</small>}
                  {canDelete && (
                    <button className="link link--danger" onClick={() => window.confirm(`Delete "${doc.title}"?`) && remove.mutate(doc)}>
                      Delete
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <Pagination page={data.page} totalPages={data.totalPages} total={data.total} onPage={setPage} />
        </>
      )}
    </div>
  );
}
