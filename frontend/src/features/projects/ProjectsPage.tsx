import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { errorMessage } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { DataTable, Pagination, SearchBox, type Column } from '../../components/DataTable';
import { Badge, Empty, ErrorNote, Loading, PageHeader, Progress } from '../../components/ui';
import { date, moneyShort, refName } from '../../lib/format';
import { useListParams } from '../../lib/hooks';
import type { Project } from '../../types';
import { projectsApi } from './api';
import { ProjectForm } from './ProjectForm';

const STATUSES = ['planning', 'active', 'on_hold', 'completed', 'cancelled'];

export function ProjectsPage() {
  const navigate = useNavigate();
  const { can } = useAuth();
  const [creating, setCreating] = useState(false);
  const { values, set, page } = useListParams(['q', 'status'] as const, { sort: '-createdAt' });

  const { data, isLoading, error, isFetching } = useQuery({
    queryKey: ['projects', values],
    queryFn: () => projectsApi.list({ ...values, page, limit: 12 }),
    placeholderData: keepPreviousData,
  });

  const columns: Column<Project>[] = [
    {
      key: 'name',
      header: 'Project',
      sort: 'name',
      render: (p) => (
        <>
          <strong>{p.name}</strong>
          <div className="muted small">
            {p.code} · {p.location?.city ?? '—'}
          </div>
        </>
      ),
    },
    { key: 'status', header: 'Status', sort: 'status', render: (p) => <Badge value={p.status} /> },
    { key: 'manager', header: 'Manager', render: (p) => refName(p.managerId) },
    {
      key: 'progress',
      header: 'Progress',
      render: (p) => (
        <div style={{ minWidth: 110 }}>
          <Progress value={p.progress} />
          <small className="muted">
            {p.tasksDone}/{p.tasksTotal} tasks
          </small>
        </div>
      ),
    },
    {
      key: 'budget',
      header: 'Budget / spent',
      sort: 'budget',
      align: 'right',
      render: (p) => (
        <>
          {moneyShort(p.budget)}
          <div className={`small ${p.overBudget ? 'text-danger' : 'muted'}`}>
            {moneyShort(p.spent)} spent{p.overBudget && ' · over'}
          </div>
        </>
      ),
    },
    { key: 'end', header: 'Expected completion', sort: 'expectedEndDate', render: (p) => date(p.expectedEndDate) },
  ];

  return (
    <>
      <PageHeader
        title="Projects"
        subtitle={data ? `${data.total} project${data.total === 1 ? '' : 's'}` : undefined}
        actions={
          can('project:create') && (
            <button className="btn btn--primary" onClick={() => setCreating(true)}>
              New project
            </button>
          )
        }
      />

      <div className="toolbar">
        <SearchBox value={values.q} onChange={(q) => set({ q })} placeholder="Search name, code or city" />
        <select value={values.status} onChange={(e) => set({ status: e.target.value })} aria-label="Status">
          <option value="">Any status</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {s.replace('_', ' ')}
            </option>
          ))}
        </select>
        {isFetching && !isLoading && <span className="muted small">Updating…</span>}
      </div>

      {isLoading && <Loading />}
      {error && <ErrorNote message={errorMessage(error)} />}
      {data && data.data.length === 0 && <Empty title="No projects match" hint="Try clearing the filters." />}
      {data && data.data.length > 0 && (
        <>
          <DataTable
            rows={data.data}
            columns={columns}
            sort={values.sort}
            onSort={(sort) => set({ sort })}
            onRowClick={(p) => navigate(`/projects/${p._id}`)}
            rowClass={(p) => (p.overBudget ? 'is-over' : undefined)}
          />
          <Pagination page={data.page} totalPages={data.totalPages} total={data.total} onPage={(p) => set({ page: String(p) })} />
        </>
      )}

      {creating && (
        <ProjectForm
          onClose={() => setCreating(false)}
          onSaved={(project) => {
            setCreating(false);
            navigate(`/projects/${project._id}`);
          }}
        />
      )}
    </>
  );
}
