import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { errorMessage } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { Pagination } from '../../components/DataTable';
import { Empty, ErrorNote, Loading, PageHeader } from '../../components/ui';
import { useListParams } from '../../lib/hooks';
import { useProjectOptions } from '../projects/api';
import { inventoryApi } from './api';
import { RequestMaterialModal } from './RequestMaterialModal';
import { RequestTable } from './RequestTable';

export function MaterialRequestsPage() {
  const { can } = useAuth();
  const [open, setOpen] = useState(false);
  const { data: projects } = useProjectOptions();
  const { values, set, page } = useListParams(['status', 'projectId', 'mine'] as const, { sort: '-createdAt' });

  const { data, isLoading, error } = useQuery({
    queryKey: ['material-requests', values],
    queryFn: () => inventoryApi.requests({ ...values, page, limit: 20 }),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHeader
        title="Material requests"
        subtitle="Approvals are handled in the Approvals queue. Approved requests are issued to site from here."
        actions={
          can('material:request') && (
            <button className="btn btn--primary" onClick={() => setOpen(true)}>
              Request material
            </button>
          )
        }
      />
      <div className="toolbar">
        <select value={values.projectId} onChange={(e) => set({ projectId: e.target.value })} aria-label="Project">
          <option value="">All projects</option>
          {projects?.map((p) => (
            <option key={p._id} value={p._id}>
              {p.name}
            </option>
          ))}
        </select>
        <div className="segmented">
          {['', 'pending', 'approved', 'fulfilled', 'rejected', 'cancelled'].map((s) => (
            <button key={s || 'all'} className={values.status === s ? 'is-active' : undefined} onClick={() => set({ status: s })}>
              {s ? s[0].toUpperCase() + s.slice(1) : 'All'}
            </button>
          ))}
        </div>
        <label className="check">
          <input type="checkbox" checked={values.mine === 'true'} onChange={(e) => set({ mine: e.target.checked ? 'true' : '' })} />
          Mine
        </label>
      </div>

      {isLoading && <Loading />}
      {error && <ErrorNote message={errorMessage(error)} />}
      {data && data.data.length === 0 && <Empty title="No requests" />}
      {data && data.data.length > 0 && (
        <>
          <RequestTable rows={data.data} sort={values.sort} onSort={(sort) => set({ sort })} />
          <Pagination page={data.page} totalPages={data.totalPages} total={data.total} onPage={(p) => set({ page: String(p) })} />
        </>
      )}
      {open && <RequestMaterialModal onClose={() => setOpen(false)} />}
    </>
  );
}
