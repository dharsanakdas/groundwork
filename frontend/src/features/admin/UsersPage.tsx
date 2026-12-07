import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { cleanParams, errorMessage, http } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { DataTable, Pagination, SearchBox, type Column } from '../../components/DataTable';
import { Modal } from '../../components/Modal';
import { useToast } from '../../components/Toasts';
import { Badge, Field, Loading, PageHeader } from '../../components/ui';
import { ROLE_NAMES, timeAgo } from '../../lib/format';
import { useListParams } from '../../lib/hooks';
import type { Page, UserSummary } from '../../types';

const STAFF_ROLES = ['org_admin', 'project_manager', 'site_engineer'];

export function UsersPage() {
  const { user } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [adding, setAdding] = useState(false);
  const { values, set, page } = useListParams(['q', 'role'] as const, { sort: 'name' });

  const { data, isLoading } = useQuery({
    queryKey: ['users', values],
    queryFn: async () => (await http.get<Page<UserSummary>>('/users', { params: cleanParams({ ...values, page, limit: 20 }) })).data,
    placeholderData: keepPreviousData,
  });

  const update = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Partial<UserSummary> }) => http.patch(`/users/${id}`, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['users'] }),
    onError: (err) => toast.error('Update failed', errorMessage(err)),
  });

  const columns: Column<UserSummary>[] = [
    {
      key: 'name',
      header: 'Name',
      sort: 'name',
      render: (u) => (
        <>
          <strong>{u.name}</strong>
          <div className="muted small">{u.email}</div>
        </>
      ),
    },
    {
      key: 'role',
      header: 'Role',
      sort: 'role',
      render: (u) =>
        u.role === 'contractor' || u._id === user?.id ? (
          ROLE_NAMES[u.role]
        ) : (
          <select className="select--sm" value={u.role} onChange={(e) => update.mutate({ id: u._id, body: { role: e.target.value as UserSummary['role'] } })}>
            {STAFF_ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_NAMES[r]}
              </option>
            ))}
          </select>
        ),
    },
    { key: 'title', header: 'Title', render: (u) => u.title ?? '—' },
    { key: 'login', header: 'Last sign-in', sort: 'lastLoginAt', render: (u) => (u.lastLoginAt ? timeAgo(u.lastLoginAt) : <span className="muted">never</span>) },
    {
      key: 'active',
      header: 'Status',
      render: (u) =>
        u._id === user?.id ? (
          <Badge value="active" text="You" />
        ) : (
          <button className="link" onClick={() => update.mutate({ id: u._id, body: { active: !u.active } })}>
            <Badge value={u.active ? 'active' : 'inactive'} /> {u.active ? 'deactivate' : 'reactivate'}
          </button>
        ),
    },
  ];

  return (
    <>
      <PageHeader
        title="People"
        subtitle="Contractor logins are managed from each contractor's profile."
        actions={
          <button className="btn btn--primary" onClick={() => setAdding(true)}>
            Add person
          </button>
        }
      />
      <div className="toolbar">
        <SearchBox value={values.q} onChange={(q) => set({ q })} placeholder="Search name, email or title" />
        <select value={values.role} onChange={(e) => set({ role: e.target.value })} aria-label="Role">
          <option value="">All roles</option>
          {[...STAFF_ROLES, 'contractor'].map((r) => (
            <option key={r} value={r}>
              {ROLE_NAMES[r]}
            </option>
          ))}
        </select>
      </div>
      {isLoading && <Loading />}
      {data && (
        <>
          <DataTable rows={data.data} columns={columns} sort={values.sort} onSort={(sort) => set({ sort })} />
          <Pagination page={data.page} totalPages={data.totalPages} total={data.total} onPage={(p) => set({ page: String(p) })} />
        </>
      )}
      {adding && <UserForm onClose={() => setAdding(false)} />}
    </>
  );
}

function UserForm({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ name: '', email: '', role: 'site_engineer', title: '', phone: '', password: '' });
  const [error, setError] = useState('');
  const save = useMutation({
    mutationFn: () => http.post('/users', form),
    onSuccess: () => {
      toast.success('Account created', form.email);
      queryClient.invalidateQueries({ queryKey: ['users'] });
      onClose();
    },
    onError: (err) => setError(errorMessage(err)),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };
  return (
    <Modal
      title="Add person"
      onClose={onClose}
      footer={
        <button className="btn btn--primary" form="user-form" disabled={save.isPending}>
          Create account
        </button>
      }
    >
      <form id="user-form" className="form-grid" onSubmit={submit}>
        <Field label="Name">
          <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required minLength={2} />
        </Field>
        <Field label="Role">
          <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
            {STAFF_ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_NAMES[r]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Email">
          <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
        </Field>
        <Field label="Job title">
          <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        </Field>
        <Field label="Phone">
          <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        </Field>
        <Field label="Temporary password" hint="At least 8 characters">
          <input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required minLength={8} autoComplete="new-password" />
        </Field>
        {error && <p className="form-error form-grid__full">{error}</p>}
      </form>
    </Modal>
  );
}
