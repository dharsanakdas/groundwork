import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { errorMessage } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { DataTable, type Column } from '../../components/DataTable';
import { useToast } from '../../components/Toasts';
import { Badge } from '../../components/ui';
import { date, money, refName } from '../../lib/format';
import type { Invoice } from '../../types';
import { contractorsApi } from './api';

export function InvoiceTable({ invoices, showContractor }: { invoices: Invoice[]; showContractor?: boolean }) {
  const { can, is } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const pay = useMutation({
    mutationFn: (inv: Invoice) => contractorsApi.pay(inv._id),
    onSuccess: (inv) => {
      toast.success('Marked as paid', inv.number);
      queryClient.invalidateQueries({ queryKey: ['contractor'] });
      queryClient.invalidateQueries({ queryKey: ['invoices'] });
    },
    onError: (err) => toast.error("Couldn't mark paid", errorMessage(err)),
  });

  const columns: Column<Invoice>[] = [
    { key: 'number', header: 'Invoice', render: (i) => <strong>{i.number}</strong> },
    ...(showContractor ? [{ key: 'contractor', header: 'Contractor', render: (i: Invoice) => refName(i.contractorId, 'companyName') } as Column<Invoice>] : []),
    { key: 'project', header: 'Project', render: (i) => refName(i.projectId) },
    { key: 'amount', header: 'Amount', align: 'right', render: (i) => money(i.amount) },
    { key: 'date', header: 'Submitted', render: (i) => date(i.createdAt) },
    {
      key: 'status',
      header: 'Status',
      render: (i) => (
        <>
          <Badge value={i.status} />
          {i.status === 'pending' && !is('contractor') && (
            <Link className="small" to={`/approvals?view=pending&type=invoice`}>
              {' '}
              review
            </Link>
          )}
        </>
      ),
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (i) =>
        i.status === 'approved' && can('invoice:pay') ? (
          <button className="btn btn--sm" onClick={() => pay.mutate(i)} disabled={pay.isPending}>
            Mark paid
          </button>
        ) : i.paidAt ? (
          <small className="muted">paid {date(i.paidAt)}</small>
        ) : null,
    },
  ];

  return <DataTable rows={invoices} columns={columns} />;
}
