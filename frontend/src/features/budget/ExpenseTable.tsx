import { DataTable, type Column } from '../../components/DataTable';
import { date, label, money, refName } from '../../lib/format';
import type { Expense } from '../../types';

const SOURCE: Record<Expense['sourceType'], string> = {
  manual: 'Manual entry',
  invoice: 'Contractor invoice',
  material_request: 'Material issued',
};

export function ExpenseTable({ rows, showProject, sort, onSort }: { rows: Expense[]; showProject?: boolean; sort?: string; onSort?: (s: string) => void }) {
  const columns: Column<Expense>[] = [
    { key: 'date', header: 'Date', sort: 'incurredOn', render: (e) => date(e.incurredOn) },
    ...(showProject ? [{ key: 'project', header: 'Project', render: (e: Expense) => refName(e.projectId) } as Column<Expense>] : []),
    { key: 'category', header: 'Category', sort: 'category', render: (e) => label(e.category) },
    {
      key: 'desc',
      header: 'Description',
      render: (e) => (
        <>
          {e.description}
          <div className="muted small">{SOURCE[e.sourceType]}</div>
        </>
      ),
    },
    { key: 'amount', header: 'Amount', sort: 'amount', align: 'right', render: (e) => money(e.amount) },
  ];
  return <DataTable rows={rows} columns={columns} sort={sort} onSort={onSort} />;
}
