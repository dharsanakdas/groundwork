import { useMutation, useQueryClient } from '@tanstack/react-query';
import { errorMessage } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { DataTable, type Column } from '../../components/DataTable';
import { useToast } from '../../components/Toasts';
import { Badge } from '../../components/ui';
import { date, money, number, refId, refName } from '../../lib/format';
import type { MaterialRequest } from '../../types';
import { inventoryApi } from './api';

/** Material requests with the actions the current user may take on each row. */
export function RequestTable({ rows, showProject = true, sort, onSort }: { rows: MaterialRequest[]; showProject?: boolean; sort?: string; onSort?: (s: string) => void }) {
  const { user, can } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['material-requests'] });
    queryClient.invalidateQueries({ queryKey: ['materials'] });
  };

  const cancel = useMutation({
    mutationFn: (r: MaterialRequest) => inventoryApi.cancel(r._id),
    onSuccess: () => {
      toast.success('Request cancelled', 'The held stock is available again.');
      refresh();
    },
    onError: (err) => toast.error("Couldn't cancel", errorMessage(err)),
  });

  const consume = useMutation({
    mutationFn: ({ r, qty }: { r: MaterialRequest; qty: number }) => inventoryApi.consume(r._id, qty),
    onSuccess: (r) => {
      toast.success('Issued to site', r.status === 'fulfilled' ? 'Request fully issued.' : undefined);
      refresh();
    },
    onError: (err) => toast.error("Couldn't issue", errorMessage(err)),
  });

  const issue = (r: MaterialRequest) => {
    const left = r.quantity - r.consumed;
    const answer = window.prompt(`How many ${refName(r.materialId, 'unit')} were taken to site? (up to ${left})`, String(left));
    const qty = Number(answer);
    if (answer && Number.isInteger(qty) && qty > 0) consume.mutate({ r, qty });
  };

  const columns: Column<MaterialRequest>[] = [
    {
      key: 'material',
      header: 'Material',
      render: (r) => (
        <>
          <strong>{refName(r.materialId)}</strong>
          <div className="muted small">{refName(r.materialId, 'sku')}</div>
        </>
      ),
    },
    ...(showProject ? [{ key: 'project', header: 'Project', render: (r: MaterialRequest) => refName(r.projectId) } as Column<MaterialRequest>] : []),
    {
      key: 'qty',
      header: 'Quantity',
      sort: 'quantity',
      align: 'right',
      render: (r) => (
        <>
          {number(r.quantity)} {refName(r.materialId, 'unit')}
          {r.consumed > 0 && <div className="muted small">{number(r.consumed)} issued</div>}
        </>
      ),
    },
    { key: 'value', header: 'Value', align: 'right', render: (r) => money(r.quantity * r.unitCost) },
    { key: 'by', header: 'Requested by', render: (r) => refName(r.requestedBy) },
    { key: 'needed', header: 'Needed by', sort: 'neededBy', render: (r) => date(r.neededBy) },
    { key: 'status', header: 'Status', sort: 'status', render: (r) => <Badge value={r.status} /> },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (r) => (
        <div className="row-actions">
          {r.status === 'pending' && refId(r.requestedBy) === user?.id && (
            <button className="btn btn--sm btn--ghost" onClick={() => cancel.mutate(r)} disabled={cancel.isPending}>
              Cancel
            </button>
          )}
          {r.status === 'approved' && can('material:consume') && (
            <button className="btn btn--sm" onClick={() => issue(r)} disabled={consume.isPending}>
              Issue
            </button>
          )}
        </div>
      ),
    },
  ];

  return <DataTable rows={rows} columns={columns} sort={sort} onSort={onSort} />;
}
