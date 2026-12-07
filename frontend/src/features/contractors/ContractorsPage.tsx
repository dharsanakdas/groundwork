import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { errorMessage } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { DataTable, Pagination, SearchBox, type Column } from '../../components/DataTable';
import { Badge, Empty, ErrorNote, Loading, PageHeader } from '../../components/ui';
import { label, moneyShort } from '../../lib/format';
import { useListParams } from '../../lib/hooks';
import type { Contractor } from '../../types';
import { contractorsApi, TRADES } from './api';
import { ContractorForm } from './ContractorForm';

export function ContractorsPage() {
  const navigate = useNavigate();
  const { can } = useAuth();
  const [adding, setAdding] = useState(false);
  const { values, set, page } = useListParams(['q', 'trade', 'status'] as const, { sort: 'companyName' });

  const { data, isLoading, error } = useQuery({
    queryKey: ['contractors', values],
    queryFn: () => contractorsApi.list({ ...values, page, limit: 15 }),
    placeholderData: keepPreviousData,
  });

  const columns: Column<Contractor>[] = [
    {
      key: 'company',
      header: 'Company',
      sort: 'companyName',
      render: (c) => (
        <>
          <strong>{c.companyName}</strong>
          <div className="muted small">
            {c.contactName} · {c.email}
          </div>
        </>
      ),
    },
    { key: 'trade', header: 'Trade', sort: 'trade', render: (c) => label(c.trade) },
    { key: 'rating', header: 'Rating', sort: 'rating', align: 'right', render: (c) => (c.rating ? c.rating.toFixed(1) : '—') },
    { key: 'work', header: 'Active work', align: 'right', render: (c) => c.activeAssignments ?? 0 },
    { key: 'agreed', header: 'Contracted', align: 'right', render: (c) => moneyShort(c.totalAgreed ?? 0) },
    { key: 'portal', header: 'Portal', render: (c) => (c.userId ? 'Yes' : <span className="muted">No</span>) },
    { key: 'status', header: 'Status', render: (c) => <Badge value={c.status} /> },
  ];

  return (
    <>
      <PageHeader
        title="Contractors"
        actions={
          can('contractor:manage') && (
            <button className="btn btn--primary" onClick={() => setAdding(true)}>
              Add contractor
            </button>
          )
        }
      />
      <div className="toolbar">
        <SearchBox value={values.q} onChange={(q) => set({ q })} placeholder="Search company, contact or email" />
        <select value={values.trade} onChange={(e) => set({ trade: e.target.value })} aria-label="Trade">
          <option value="">All trades</option>
          {TRADES.map((t) => (
            <option key={t} value={t}>
              {label(t)}
            </option>
          ))}
        </select>
        <select value={values.status} onChange={(e) => set({ status: e.target.value })} aria-label="Status">
          <option value="">Any status</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
      </div>

      {isLoading && <Loading />}
      {error && <ErrorNote message={errorMessage(error)} />}
      {data && data.data.length === 0 && <Empty title="No contractors match" />}
      {data && data.data.length > 0 && (
        <>
          <DataTable rows={data.data} columns={columns} sort={values.sort} onSort={(sort) => set({ sort })} onRowClick={(c) => navigate(`/contractors/${c._id}`)} />
          <Pagination page={data.page} totalPages={data.totalPages} total={data.total} onPage={(p) => set({ page: String(p) })} />
        </>
      )}
      {adding && <ContractorForm onClose={() => setAdding(false)} />}
    </>
  );
}
