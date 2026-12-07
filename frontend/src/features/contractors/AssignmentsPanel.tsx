import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { errorMessage } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { Modal } from '../../components/Modal';
import { useToast } from '../../components/Toasts';
import { Badge, Empty, Field, Loading, Progress } from '../../components/ui';
import { date, money, refName, timeAgo } from '../../lib/format';
import type { Assignment, Project } from '../../types';
import { contractorsApi } from './api';
import { InvoiceTable } from './InvoiceTable';

/** Project tab: who is hired on this site, for how much, how far along, and what they've billed. */
export function AssignmentsPanel({ project }: { project: Project }) {
  const { is } = useAuth();
  const [hiring, setHiring] = useState(false);
  const { data, isLoading } = useQuery({
    queryKey: ['assignments', project._id],
    queryFn: () => contractorsApi.assignments({ projectId: project._id, limit: 50 }),
  });
  const { data: invoices } = useQuery({
    queryKey: ['invoices', project._id],
    queryFn: () => contractorsApi.invoices({ projectId: project._id, limit: 50 }),
    enabled: !is('site_engineer'),
  });

  return (
    <div className="stack">
      <div className="toolbar">
        <span className="muted">Work packages on this site</span>
        <span className="toolbar__spacer" />
        {project.canManage && (
          <button className="btn btn--primary" onClick={() => setHiring(true)}>
            Assign contractor
          </button>
        )}
      </div>
      {isLoading && <Loading />}
      {data && data.data.length === 0 && <Empty title="No contractors on this project yet" />}
      <div className="assignment-grid">
        {data?.data.map((a) => <AssignmentCard key={a._id} assignment={a} />)}
      </div>
      {invoices && invoices.data.length > 0 && (
        <section className="card">
          <h3>Invoices</h3>
          <InvoiceTable invoices={invoices.data} showContractor />
        </section>
      )}
      {hiring && <AssignForm project={project} onClose={() => setHiring(false)} />}
    </div>
  );
}

function AssignmentCard({ assignment: a }: { assignment: Assignment }) {
  const latest = a.progressUpdates[a.progressUpdates.length - 1];
  return (
    <article className="card assignment">
      <div className="assignment__head">
        <div>
          <strong>{refName(a.contractorId, 'companyName')}</strong>
          <div className="muted small">{a.title}</div>
        </div>
        <Badge value={a.status} />
      </div>
      <Progress value={a.progress} />
      <div className="assignment__meta small">
        <span>{a.progress}% complete</span>
        <span>{money(a.agreedCost)}</span>
      </div>
      {latest && (
        <p className="small muted">
          “{latest.note || 'No note'}” · {timeAgo(latest.createdAt)}
        </p>
      )}
      <p className="small muted">
        {date(a.startDate)} – {date(a.endDate)}
      </p>
    </article>
  );
}

function AssignForm({ project, onClose }: { project: Project; onClose: () => void }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const { data: contractors } = useQuery({
    queryKey: ['contractors', 'options'],
    queryFn: async () => (await contractorsApi.list({ status: 'active', limit: 100 })).data,
  });
  const [form, setForm] = useState({ contractorId: '', title: '', scope: '', agreedCost: '', startDate: '', endDate: '' });
  const [error, setError] = useState('');

  const assign = useMutation({
    mutationFn: () =>
      contractorsApi.assign({
        ...form,
        projectId: project._id,
        agreedCost: Number(form.agreedCost),
        startDate: form.startDate || undefined,
        endDate: form.endDate || undefined,
      }),
    onSuccess: () => {
      toast.success('Contractor assigned');
      queryClient.invalidateQueries({ queryKey: ['assignments', project._id] });
      onClose();
    },
    onError: (err) => setError(errorMessage(err)),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    assign.mutate();
  };

  return (
    <Modal
      title="Assign contractor"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn--ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn--primary" form="assign-form" disabled={assign.isPending}>
            Assign
          </button>
        </>
      }
    >
      <form id="assign-form" className="stack" onSubmit={submit}>
        <Field label="Contractor">
          <select value={form.contractorId} onChange={(e) => setForm({ ...form, contractorId: e.target.value })} required>
            <option value="">Choose…</option>
            {contractors?.map((c) => (
              <option key={c._id} value={c._id}>
                {c.companyName} ({c.trade})
              </option>
            ))}
          </select>
        </Field>
        <Field label="Work package">
          <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required minLength={3} placeholder="e.g. Electrical rough-in, towers A–B" />
        </Field>
        <Field label="Scope">
          <textarea rows={3} value={form.scope} onChange={(e) => setForm({ ...form, scope: e.target.value })} />
        </Field>
        <Field label="Agreed cost (₹)">
          <input type="number" min={1} value={form.agreedCost} onChange={(e) => setForm({ ...form, agreedCost: e.target.value })} required />
        </Field>
        <div className="form-grid">
          <Field label="Start">
            <input type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
          </Field>
          <Field label="End">
            <input type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
          </Field>
        </div>
        {error && <p className="form-error">{error}</p>}
      </form>
    </Modal>
  );
}
