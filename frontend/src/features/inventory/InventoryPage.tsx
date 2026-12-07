import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { errorMessage } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { DataTable, Pagination, SearchBox, type Column } from '../../components/DataTable';
import { Empty, ErrorNote, Loading, PageHeader } from '../../components/ui';
import { label, money, number } from '../../lib/format';
import { useListParams } from '../../lib/hooks';
import type { Material } from '../../types';
import { inventoryApi, MATERIAL_CATEGORIES } from './api';
import { MaterialForm } from './MaterialForm';
import { MovementLog } from './MovementLog';
import { RequestMaterialModal } from './RequestMaterialModal';
import { StockAdjustModal } from './StockAdjustModal';

export function InventoryPage() {
  const { can } = useAuth();
  const { values, set, page } = useListParams(['q', 'category', 'lowStock'] as const, { sort: 'name' });
  const [adjusting, setAdjusting] = useState<Material | null>(null);
  const [ledger, setLedger] = useState<Material | null>(null);
  const [requesting, setRequesting] = useState<Material | null>(null);
  const [adding, setAdding] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ['materials', values],
    queryFn: () => inventoryApi.materials({ ...values, page, limit: 20 }),
    placeholderData: keepPreviousData,
  });

  const columns: Column<Material>[] = [
    {
      key: 'name',
      header: 'Material',
      sort: 'name',
      render: (m) => (
        <>
          <strong>{m.name}</strong>
          <div className="muted small">
            {m.sku} · {label(m.category)}
          </div>
        </>
      ),
    },
    { key: 'onhand', header: 'On hand', sort: 'quantity', align: 'right', render: (m) => `${number(m.quantity)} ${m.unit}` },
    { key: 'reserved', header: 'Reserved', sort: 'reserved', align: 'right', render: (m) => number(m.reserved) },
    {
      key: 'available',
      header: 'Available',
      align: 'right',
      render: (m) => {
        const low = m.available <= m.reorderLevel;
        return (
          <span className={low ? 'text-danger' : undefined} title={low ? `At or below reorder level (${m.reorderLevel})` : undefined}>
            {number(m.available)}
            {low && <small> · low</small>}
          </span>
        );
      },
    },
    { key: 'cost', header: 'Unit cost', sort: 'unitCost', align: 'right', render: (m) => money(m.unitCost) },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (m) => (
        <div className="row-actions" onClick={(e) => e.stopPropagation()}>
          {can('material:request') && (
            <button className="btn btn--sm" onClick={() => setRequesting(m)} disabled={m.available <= 0}>
              Request
            </button>
          )}
          {can('material:manage') && (
            <button className="btn btn--sm btn--ghost" onClick={() => setAdjusting(m)}>
              Adjust
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Inventory"
        subtitle="Central yard stock. Requests hold stock as soon as they're made, so two sites can't be promised the same bags."
        actions={
          can('material:manage') && (
            <button className="btn btn--primary" onClick={() => setAdding(true)}>
              Add material
            </button>
          )
        }
      />
      <div className="toolbar">
        <SearchBox value={values.q} onChange={(q) => set({ q })} placeholder="Search name or SKU" />
        <select value={values.category} onChange={(e) => set({ category: e.target.value })} aria-label="Category">
          <option value="">All categories</option>
          {MATERIAL_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {label(c)}
            </option>
          ))}
        </select>
        <label className="check">
          <input type="checkbox" checked={values.lowStock === 'true'} onChange={(e) => set({ lowStock: e.target.checked ? 'true' : '' })} />
          Low stock only
        </label>
      </div>

      {isLoading && <Loading />}
      {error && <ErrorNote message={errorMessage(error)} />}
      {data && data.data.length === 0 && <Empty title="No materials match" />}
      {data && data.data.length > 0 && (
        <>
          <DataTable rows={data.data} columns={columns} sort={values.sort} onSort={(sort) => set({ sort })} onRowClick={setLedger} />
          <Pagination page={data.page} totalPages={data.totalPages} total={data.total} onPage={(p) => set({ page: String(p) })} />
        </>
      )}

      {adding && <MaterialForm onClose={() => setAdding(false)} />}
      {adjusting && <StockAdjustModal material={adjusting} onClose={() => setAdjusting(null)} />}
      {ledger && <MovementLog material={ledger} onClose={() => setLedger(null)} />}
      {requesting && <RequestMaterialModal materialId={requesting._id} onClose={() => setRequesting(null)} />}
    </>
  );
}
