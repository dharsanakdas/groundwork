import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { errorMessage, http } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { Modal } from '../../components/Modal';
import { useToast } from '../../components/Toasts';
import { Field, Loading, PageHeader } from '../../components/ui';
import { date } from '../../lib/format';
import type { Organization } from '../../types';

export function OrganizationsPage() {
  const { switchOrg } = useAuth();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const { data, isLoading } = useQuery({
    queryKey: ['organizations'],
    queryFn: async () => (await http.get<{ data: Organization[] }>('/organizations')).data.data,
  });

  return (
    <>
      <PageHeader
        title="Organizations"
        subtitle="Each organization's data is fully isolated. Open one to work inside it as a platform admin."
        actions={
          <button className="btn btn--primary" onClick={() => setCreating(true)}>
            New organization
          </button>
        }
      />
      {isLoading && <Loading />}
      <div className="org-grid">
        {data?.map((o) => (
          <article key={o._id} className="card org-card">
            <h3>{o.name}</h3>
            <p className="muted small">
              {o.city ?? '—'} · since {date(o.createdAt)}
            </p>
            <div className="org-card__nums">
              <span>
                <strong>{o.users ?? 0}</strong> people
              </span>
              <span>
                <strong>{o.projects ?? 0}</strong> projects
              </span>
            </div>
            <button
              className="btn btn--sm"
              onClick={() => {
                switchOrg(o._id);
                navigate('/');
              }}
            >
              Open
            </button>
          </article>
        ))}
      </div>
      {creating && <OrganizationForm onClose={() => setCreating(false)} />}
    </>
  );
}

function OrganizationForm({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ name: '', city: '', adminName: '', adminEmail: '', adminPassword: '' });
  const [error, setError] = useState('');
  const save = useMutation({
    mutationFn: () =>
      http.post('/organizations', {
        name: form.name,
        city: form.city || undefined,
        admin: { name: form.adminName, email: form.adminEmail, password: form.adminPassword },
      }),
    onSuccess: () => {
      toast.success('Organization created', form.name);
      queryClient.invalidateQueries({ queryKey: ['organizations'] });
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
      title="New organization"
      onClose={onClose}
      footer={
        <button className="btn btn--primary" form="org-form" disabled={save.isPending}>
          Create
        </button>
      }
    >
      <form id="org-form" className="stack" onSubmit={submit}>
        <Field label="Company name">
          <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required minLength={2} />
        </Field>
        <Field label="City">
          <input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
        </Field>
        <p className="eyebrow">First administrator</p>
        <Field label="Name">
          <input value={form.adminName} onChange={(e) => setForm({ ...form, adminName: e.target.value })} required minLength={2} />
        </Field>
        <Field label="Email">
          <input type="email" value={form.adminEmail} onChange={(e) => setForm({ ...form, adminEmail: e.target.value })} required />
        </Field>
        <Field label="Temporary password">
          <input type="password" value={form.adminPassword} onChange={(e) => setForm({ ...form, adminPassword: e.target.value })} required minLength={8} autoComplete="new-password" />
        </Field>
        {error && <p className="form-error">{error}</p>}
      </form>
    </Modal>
  );
}
