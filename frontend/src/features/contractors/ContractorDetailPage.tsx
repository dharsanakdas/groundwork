import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { errorMessage } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { Badge, Empty, ErrorNote, Loading, Progress, Stat } from '../../components/ui';
import { date, label, money, moneyShort, refId, refName } from '../../lib/format';
import { contractorsApi } from './api';
import { ContractorForm } from './ContractorForm';
import { InvoiceTable } from './InvoiceTable';

export function ContractorDetailPage() {
  const { contractorId } = useParams();
  const { can } = useAuth();
  const [editing, setEditing] = useState(false);
  const { data: c, isLoading, error } = useQuery({
    queryKey: ['contractor', contractorId],
    queryFn: () => contractorsApi.get(contractorId!),
  });

  if (isLoading) return <Loading />;
  if (error || !c) return <ErrorNote message={errorMessage(error, 'Contractor not found')} />;

  return (
    <>
      <div className="crumbs">
        <Link to="/contractors">Contractors</Link> / {c.companyName}
      </div>
      <div className="project-head">
        <div>
          <h1>
            {c.companyName} <Badge value={c.status} />
          </h1>
          <p className="muted">
            {label(c.trade)} · {c.contactName} · {c.email}
            {c.phone && ` · ${c.phone}`}
            {c.licenseNo && ` · ${c.licenseNo}`}
          </p>
        </div>
        {can('contractor:manage') && (
          <button className="btn btn--ghost" onClick={() => setEditing(true)}>
            Edit
          </button>
        )}
      </div>

      <section className="stats stats--4">
        <Stat label="Contracted" value={moneyShort(c.totals.agreed)} />
        <Stat label="Invoiced" value={moneyShort(c.totals.invoiced)} />
        <Stat label="Approved" value={moneyShort(c.totals.approved)} />
        <Stat label="Paid" value={moneyShort(c.totals.paid)} note={c.totals.approved > c.totals.paid ? `${moneyShort(c.totals.approved - c.totals.paid)} due` : undefined} />
      </section>

      <section className="card">
        <h3>Work assignments</h3>
        {c.assignments.length === 0 && <Empty title="No assignments yet" hint="Assign work from a project's Contractors tab." />}
        <ul className="list">
          {c.assignments.map((a) => (
            <li key={a._id} className="list__row list__row--wide">
              <div>
                <strong>{a.title}</strong>
                <div className="muted small">
                  <Link to={`/projects/${refId(a.projectId)}?tab=contractors`}>{refName(a.projectId)}</Link> · {date(a.startDate)} – {date(a.endDate)}
                </div>
              </div>
              <div style={{ width: 160 }}>
                <Progress value={a.progress} />
                <small className="muted">{a.progress}% reported</small>
              </div>
              <div className="list__end">
                <strong>{money(a.agreedCost)}</strong>
                <Badge value={a.status} />
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="card">
        <h3>Invoices</h3>
        {c.invoices.length === 0 ? <Empty title="No invoices" /> : <InvoiceTable invoices={c.invoices} />}
      </section>

      {editing && <ContractorForm contractor={c} onClose={() => setEditing(false)} />}
    </>
  );
}
