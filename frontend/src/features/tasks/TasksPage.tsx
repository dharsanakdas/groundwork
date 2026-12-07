import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { errorMessage } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { DataTable, Pagination, SearchBox, type Column } from '../../components/DataTable';
import { Badge, Empty, ErrorNote, Loading, PageHeader } from '../../components/ui';
import { date, isOverdue, refId, refName } from '../../lib/format';
import { useListParams } from '../../lib/hooks';
import type { Task } from '../../types';
import { useProjectOptions } from '../projects/api';
import { tasksApi } from './api';

export function TasksPage() {
  const navigate = useNavigate();
  const { is } = useAuth();
  const { data: projects } = useProjectOptions();
  const { values, set, page } = useListParams(['q', 'status', 'priority', 'projectId', 'mine', 'overdue'] as const, { sort: 'dueDate' });

  const { data, isLoading, error } = useQuery({
    queryKey: ['tasks', values],
    queryFn: () => tasksApi.list({ ...values, page, limit: 20 }),
    placeholderData: keepPreviousData,
  });

  const columns: Column<Task>[] = [
    {
      key: 'title',
      header: 'Task',
      sort: 'title',
      render: (t) => (
        <>
          <strong>{t.title}</strong>
          <div className="muted small">{refName(t.projectId)}</div>
        </>
      ),
    },
    { key: 'status', header: 'Status', sort: 'status', render: (t) => <Badge value={t.status} /> },
    { key: 'priority', header: 'Priority', render: (t) => <Badge value={t.priority} /> },
    { key: 'assignee', header: 'Assignee', render: (t) => refName(t.assigneeId) },
    {
      key: 'due',
      header: 'Due',
      sort: 'dueDate',
      render: (t) => <span className={isOverdue(t.dueDate, t.status) ? 'text-danger' : undefined}>{date(t.dueDate)}</span>,
    },
  ];

  return (
    <>
      <PageHeader title={is('contractor') ? 'My tasks' : 'Tasks'} subtitle={data ? `${data.total} matching` : undefined} />

      <div className="toolbar">
        <SearchBox value={values.q} onChange={(q) => set({ q })} placeholder="Search tasks" />
        <select value={values.projectId} onChange={(e) => set({ projectId: e.target.value })} aria-label="Project">
          <option value="">All projects</option>
          {projects?.map((p) => (
            <option key={p._id} value={p._id}>
              {p.name}
            </option>
          ))}
        </select>
        <select value={values.status} onChange={(e) => set({ status: e.target.value })} aria-label="Status">
          <option value="">Any status</option>
          <option value="todo">To do</option>
          <option value="in_progress">In progress</option>
          <option value="review">In review</option>
          <option value="done">Done</option>
        </select>
        <select value={values.priority} onChange={(e) => set({ priority: e.target.value })} aria-label="Priority">
          <option value="">Any priority</option>
          {['critical', 'high', 'medium', 'low'].map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        {!is('contractor') && (
          <label className="check">
            <input type="checkbox" checked={values.mine === 'true'} onChange={(e) => set({ mine: e.target.checked ? 'true' : '' })} />
            Assigned to me
          </label>
        )}
        <label className="check">
          <input type="checkbox" checked={values.overdue === 'true'} onChange={(e) => set({ overdue: e.target.checked ? 'true' : '' })} />
          Overdue only
        </label>
      </div>

      {isLoading && <Loading />}
      {error && <ErrorNote message={errorMessage(error)} />}
      {data && data.data.length === 0 && <Empty title="No tasks match these filters" />}
      {data && data.data.length > 0 && (
        <>
          <DataTable
            rows={data.data}
            columns={columns}
            sort={values.sort}
            onSort={(sort) => set({ sort })}
            onRowClick={(t) => navigate(`/projects/${refId(t.projectId)}?tab=board&task=${t._id}`)}
          />
          <Pagination page={data.page} totalPages={data.totalPages} total={data.total} onPage={(p) => set({ page: String(p) })} />
        </>
      )}
    </>
  );
}
