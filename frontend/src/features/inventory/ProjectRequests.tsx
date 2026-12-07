import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useAuth } from '../../auth/AuthProvider';
import { Pagination } from '../../components/DataTable';
import { Empty, Loading } from '../../components/ui';
import { inventoryApi } from './api';
import { RequestMaterialModal } from './RequestMaterialModal';
import { RequestTable } from './RequestTable';

export function ProjectRequests({ projectId }: { projectId: string }) {
  const { can } = useAuth();
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(false);
  const { data, isLoading } = useQuery({
    queryKey: ['material-requests', 'project', projectId, page],
    queryFn: () => inventoryApi.requests({ projectId, page, limit: 15 }),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <div className="toolbar">
        <span className="muted">Materials requested for this site</span>
        <span className="toolbar__spacer" />
        {can('material:request') && (
          <button className="btn btn--primary" onClick={() => setOpen(true)}>
            Request material
          </button>
        )}
      </div>
      {isLoading && <Loading />}
      {data && data.data.length === 0 && <Empty title="Nothing requested yet" />}
      {data && data.data.length > 0 && (
        <>
          <RequestTable rows={data.data} showProject={false} />
          <Pagination page={data.page} totalPages={data.totalPages} total={data.total} onPage={setPage} />
        </>
      )}
      {open && <RequestMaterialModal projectId={projectId} onClose={() => setOpen(false)} />}
    </>
  );
}
