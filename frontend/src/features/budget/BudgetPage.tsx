import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Pagination } from '../../components/DataTable';
import { Loading, PageHeader, Progress } from '../../components/ui';
import { label, moneyShort } from '../../lib/format';
import { useListParams } from '../../lib/hooks';
import { useDashboard } from '../dashboard/api';
import { useProjectOptions } from '../projects/api';
import { budgetApi } from './api';
import { ExpenseForm } from './ExpenseForm';
import { ExpenseTable } from './ExpenseTable';

export function BudgetPage() {
  const [adding, setAdding] = useState(false);
  const { data: overview } = useDashboard('');
  const { data: projects } = useProjectOptions();
  const { values, set, page } = useListParams(['projectId', 'category'] as const, { sort: '-incurredOn' });
  const { data: expenses, isLoading } = useQuery({
    queryKey: ['expenses', values],
    queryFn: () => budgetApi.expenses({ ...values, page, limit: 15 }),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHeader
        title="Budget"
        subtitle="Estimated budgets against actual spend. Projects over budget are flagged in red."
        actions={
          <button className="btn btn--primary" onClick={() => setAdding(true)}>
            Record expense
          </button>
        }
      />

      <section className="card">
        <h3>By project</h3>
        {!overview && <Loading />}
        <div className="budget-rows">
          {overview?.projects.map((p) => (
            <Link key={p._id} to={`/projects/${p._id}?tab=budget`} className={`budget-row${p.overBudget ? ' is-over' : ''}`}>
              <div className="budget-row__name">
                <strong>{p.name}</strong>
                <small className="muted">
                  {p.code} · {label(p.status)}
                </small>
              </div>
              <div className="budget-row__bar">
                <Progress value={p.utilization} tone={p.overBudget ? 'danger' : p.utilization > 85 ? 'warn' : undefined} />
              </div>
              <div className="budget-row__nums">
                <span>
                  {moneyShort(p.spent)} / {moneyShort(p.budget)}
                </span>
                <small className={p.overBudget ? 'text-danger' : 'muted'}>
                  {p.utilization}%{p.overBudget && ` · over by ${moneyShort(p.spent - p.budget)}`}
                </small>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section className="card">
        <div className="card__head">
          <h3>Expense ledger</h3>
          <div className="toolbar toolbar--inline">
            <select value={values.projectId} onChange={(e) => set({ projectId: e.target.value })} aria-label="Project">
              <option value="">All projects</option>
              {projects?.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.name}
                </option>
              ))}
            </select>
            <select value={values.category} onChange={(e) => set({ category: e.target.value })} aria-label="Category">
              <option value="">All categories</option>
              {['material', 'contractor', 'labour', 'equipment', 'permits', 'other'].map((c) => (
                <option key={c} value={c}>
                  {label(c)}
                </option>
              ))}
            </select>
          </div>
        </div>
        {isLoading && <Loading />}
        {expenses && (
          <>
            <ExpenseTable rows={expenses.data} showProject sort={values.sort} onSort={(sort) => set({ sort })} />
            <Pagination page={expenses.page} totalPages={expenses.totalPages} total={expenses.total} onPage={(p) => set({ page: String(p) })} />
          </>
        )}
      </section>
      {adding && <ExpenseForm onClose={() => setAdding(false)} />}
    </>
  );
}
