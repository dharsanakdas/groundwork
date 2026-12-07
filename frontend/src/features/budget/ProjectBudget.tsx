import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Pagination } from '../../components/DataTable';
import { Loading, Progress, Stat } from '../../components/ui';
import { moneyShort } from '../../lib/format';
import type { Project } from '../../types';
import { CategoryBreakdown } from '../dashboard/SpendTrendChart';
import { budgetApi } from './api';
import { ExpenseForm } from './ExpenseForm';
import { ExpenseTable } from './ExpenseTable';

export function ProjectBudget({ project }: { project: Project }) {
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const { data: b } = useQuery({ queryKey: ['budget', project._id], queryFn: () => budgetApi.project(project._id) });
  const { data: expenses } = useQuery({
    queryKey: ['expenses', project._id, page],
    queryFn: () => budgetApi.expenses({ projectId: project._id, page, limit: 12 }),
    placeholderData: keepPreviousData,
  });

  if (!b) return <Loading />;

  return (
    <div className="stack">
      {b.overBudget && <div className="banner banner--danger">This project has spent more than its budget.</div>}
      {b.atRisk && <div className="banner banner--warn">Pending invoices and held materials would take this project over budget.</div>}

      <section className="stats stats--4">
        <Stat label="Budget" value={moneyShort(b.budget)} />
        <Stat label="Spent" value={moneyShort(b.spent)} note={`${b.utilization}% used`} tone={b.overBudget ? 'danger' : undefined} />
        <Stat label="Committed" value={moneyShort(b.committed)} note="pending invoices + held stock" tone={b.atRisk ? 'warn' : undefined} />
        <Stat label={b.remaining >= 0 ? 'Remaining' : 'Over by'} value={moneyShort(Math.abs(b.remaining))} tone={b.remaining < 0 ? 'danger' : 'ok'} />
      </section>

      <section className="card">
        <div className="card__head">
          <h3>Utilization</h3>
          <span className="muted small">contractor payments made: {moneyShort(b.contractorPaid)}</span>
        </div>
        <Progress value={b.utilization} tone={b.overBudget ? 'danger' : b.atRisk ? 'warn' : undefined} />
        <div className="budget-scale small muted">
          <span>0</span>
          <span>projected {moneyShort(b.projected)}</span>
          <span>{moneyShort(b.budget)}</span>
        </div>
        <CategoryBreakdown data={b.byCategory} />
      </section>

      <section className="card">
        <div className="card__head">
          <h3>Expenses</h3>
          {project.canManage && (
            <button className="btn btn--sm btn--primary" onClick={() => setAdding(true)}>
              Record expense
            </button>
          )}
        </div>
        {expenses && (
          <>
            <ExpenseTable rows={expenses.data} />
            <Pagination page={expenses.page} totalPages={expenses.totalPages} total={expenses.total} onPage={setPage} />
          </>
        )}
      </section>
      {adding && <ExpenseForm projectId={project._id} onClose={() => setAdding(false)} />}
    </div>
  );
}
