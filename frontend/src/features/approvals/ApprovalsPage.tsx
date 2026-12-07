import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { errorMessage } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { Pagination } from '../../components/DataTable';
import { Empty, ErrorNote, Loading, PageHeader } from '../../components/ui';
import { useListParams } from '../../lib/hooks';
import { approvalsApi } from './api';
import { ApprovalCard } from './ApprovalCard';

const VIEWS = [
  { id: 'mine', label: 'Waiting on me' },
  { id: 'pending', label: 'All pending' },
  { id: 'approved', label: 'Approved' },
  { id: 'rejected', label: 'Rejected' },
  { id: 'all', label: 'Everything' },
];

export function ApprovalsPage() {
  const { is } = useAuth();
  const [search] = useSearchParams();
  const focus = search.get('focus');
  const reviewer = is('org_admin', 'project_manager');
  const { values, set, page } = useListParams(['view', 'type'] as const, { view: reviewer ? 'mine' : 'all' });

  const params = {
    page,
    limit: 15,
    type: values.type,
    actionable: values.view === 'mine' ? 'true' : undefined,
    status: ['pending', 'approved', 'rejected'].includes(values.view) ? values.view : undefined,
  };

  const { data, isLoading, error } = useQuery({
    queryKey: ['approvals', params],
    queryFn: () => approvalsApi.list(params),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHeader
        title="Approvals"
        subtitle={reviewer ? 'Material requests, contractor invoices and milestone sign-offs that need a decision.' : 'Requests you have submitted.'}
      />
      <div className="toolbar">
        <div className="segmented">
          {VIEWS.filter((v) => reviewer || v.id !== 'mine').map((v) => (
            <button key={v.id} className={values.view === v.id ? 'is-active' : undefined} onClick={() => set({ view: v.id })}>
              {v.label}
            </button>
          ))}
        </div>
        <select value={values.type} onChange={(e) => set({ type: e.target.value })} aria-label="Type">
          <option value="">All types</option>
          <option value="material_request">Material requests</option>
          <option value="invoice">Invoices</option>
          <option value="milestone">Milestones</option>
        </select>
      </div>

      {isLoading && <Loading />}
      {error && <ErrorNote message={errorMessage(error)} />}
      {data && data.data.length === 0 && (
        <Empty title={values.view === 'mine' ? 'Nothing is waiting on you' : 'No approvals here'} hint={values.view === 'mine' ? 'New requests show up here as they arrive.' : undefined} />
      )}
      <div className="stack">
        {data?.data.map((a) => <ApprovalCard key={a._id} approval={a} highlight={a._id === focus} />)}
      </div>
      {data && <Pagination page={data.page} totalPages={data.totalPages} total={data.total} onPage={(p) => set({ page: String(p) })} />}
    </>
  );
}
