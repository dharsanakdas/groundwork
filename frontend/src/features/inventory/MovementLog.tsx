import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Pagination } from '../../components/DataTable';
import { Drawer } from '../../components/Modal';
import { Loading } from '../../components/ui';
import { label, number, refName, timeAgo } from '../../lib/format';
import type { Material } from '../../types';
import { inventoryApi } from './api';

/** The stock ledger for one material: every receipt, hold, release and issue. */
export function MovementLog({ material, onClose }: { material: Material; onClose: () => void }) {
  const [page, setPage] = useState(1);
  const { data, isLoading } = useQuery({
    queryKey: ['movements', material._id, page],
    queryFn: () => inventoryApi.movements(material._id, page),
  });

  return (
    <Drawer title={<strong>{material.name} · stock ledger</strong>} onClose={onClose}>
      <p className="muted small">
        {material.sku} · {number(material.quantity)} on hand · {number(material.reserved)} reserved · {number(material.available)} available
      </p>
      {isLoading && <Loading />}
      <ul className="ledger">
        {data?.data.map((m) => (
          <li key={m._id} className={`ledger__row ledger__row--${m.type}`}>
            <div>
              <strong>{label(m.type)}</strong> <span className="ledger__qty">{m.quantity > 0 ? `+${number(m.quantity)}` : number(m.quantity)}</span>
              <div className="muted small">
                {m.reason}
                {m.projectId && ` · ${refName(m.projectId)}`}
              </div>
            </div>
            <div className="ledger__side small">
              <span>{refName(m.actorId)}</span>
              <span className="muted">{timeAgo(m.createdAt)}</span>
              {m.quantityAfter !== undefined && (
                <span className="muted">
                  → {number(m.quantityAfter)} / {number(m.reservedAfter ?? 0)} res.
                </span>
              )}
            </div>
          </li>
        ))}
      </ul>
      {data && <Pagination page={data.page} totalPages={data.totalPages} total={data.total} onPage={setPage} />}
    </Drawer>
  );
}
