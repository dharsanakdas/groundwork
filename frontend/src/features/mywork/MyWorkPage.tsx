import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { errorMessage } from '../../api/client';
import { Modal } from '../../components/Modal';
import { useToast } from '../../components/Toasts';
import { Badge, Empty, ErrorNote, Field, Loading, PageHeader, Progress, Stat } from '../../components/ui';
import { date, money, moneyShort, refId, refName } from '../../lib/format';
import type { Assignment } from '../../types';
import { contractorsApi } from '../contractors/api';
import { InvoiceTable } from '../contractors/InvoiceTable';
import { tasksApi } from '../tasks/api';

/** Contractor portal: only their company's assignments, tasks and invoices. */
export function MyWorkPage() {
  const { data: me, isLoading, error } = useQuery({ queryKey: ['contractor-me'], queryFn: contractorsApi.me });
  const { data: tasks } = useQuery({
    queryKey: ['tasks', 'mine-open'],
    queryFn: () => tasksApi.list({ limit: 8, sort: 'dueDate', status: '' }),
  });
  const [reporting, setReporting] = useState<Assignment | null>(null);
  const [invoicing, setInvoicing] = useState<Assignment | null>(null);

  if (isLoading) return <Loading />;
  if (error || !me) return <ErrorNote message={errorMessage(error)} />;

  const billed = (a: Assignment) =>
    me.invoices.filter((i) => refId(i.assignmentId) === a._id && i.status !== 'rejected').reduce((acc, i) => acc + i.amount, 0);

  return (
    <>
      <PageHeader title={me.companyName} subtitle="Your assignments, tasks and invoices" />
      <section className="stats stats--4">
        <Stat label="Contracted" value={moneyShort(me.totals.agreed)} />
        <Stat label="Invoiced" value={moneyShort(me.totals.invoiced)} />
        <Stat label="Approved" value={moneyShort(me.totals.approved)} />
        <Stat label="Paid to you" value={moneyShort(me.totals.paid)} />
      </section>

      <section className="card">
        <h3>Assignments</h3>
        {me.assignments.length === 0 && <Empty title="No work assigned yet" />}
        <ul className="list">
          {me.assignments.map((a) => (
            <li key={a._id} className="list__row list__row--wide">
              <div>
                <strong>{a.title}</strong>
                <div className="muted small">
                  <Link to={`/projects/${refId(a.projectId)}`}>{refName(a.projectId)}</Link> · {money(a.agreedCost)} agreed · {money(a.agreedCost - billed(a))} left to bill
                </div>
              </div>
              <div style={{ width: 160 }}>
                <Progress value={a.progress} />
                <small className="muted">{a.progress}%</small>
              </div>
              <div className="row-actions">
                <Badge value={a.status} />
                {a.status === 'active' && (
                  <>
                    <button className="btn btn--sm" onClick={() => setReporting(a)}>
                      Report progress
                    </button>
                    <button className="btn btn--sm btn--ghost" onClick={() => setInvoicing(a)} disabled={billed(a) >= a.agreedCost}>
                      Submit invoice
                    </button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="card">
        <div className="card__head">
          <h3>My tasks</h3>
          <Link to="/tasks">All tasks</Link>
        </div>
        {tasks?.data.length === 0 && <p className="muted">No tasks assigned to you.</p>}
        <ul className="list">
          {tasks?.data.map((t) => (
            <li key={t._id} className="list__row">
              <Link to={`/projects/${refId(t.projectId)}?tab=board&task=${t._id}`}>{t.title}</Link>
              <div className="list__end">
                <span className="muted small">due {date(t.dueDate)}</span>
                <Badge value={t.status} />
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="card">
        <h3>Invoices</h3>
        {me.invoices.length === 0 ? <p className="muted">No invoices submitted.</p> : <InvoiceTable invoices={me.invoices} />}
      </section>

      {reporting && <ProgressForm assignment={reporting} onClose={() => setReporting(null)} />}
      {invoicing && <InvoiceForm assignment={invoicing} remaining={invoicing.agreedCost - billed(invoicing)} onClose={() => setInvoicing(null)} />}
    </>
  );
}

function ProgressForm({ assignment, onClose }: { assignment: Assignment; onClose: () => void }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [percent, setPercent] = useState(String(assignment.progress));
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const save = useMutation({
    mutationFn: () => contractorsApi.reportProgress(assignment._id, Number(percent), note),
    onSuccess: () => {
      toast.success('Progress sent to the project manager');
      queryClient.invalidateQueries({ queryKey: ['contractor-me'] });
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
      title={`Progress · ${assignment.title}`}
      onClose={onClose}
      footer={
        <button className="btn btn--primary" form="progress-form" disabled={save.isPending}>
          Send
        </button>
      }
    >
      <form id="progress-form" className="stack" onSubmit={submit}>
        <Field label={`Completed: ${percent}%`} hint={`Last reported ${assignment.progress}%. Progress can't go down.`}>
          <input type="range" min={assignment.progress} max={100} step={5} value={percent} onChange={(e) => setPercent(e.target.value)} />
        </Field>
        <Field label="What was done">
          <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
        </Field>
        {error && <p className="form-error">{error}</p>}
      </form>
    </Modal>
  );
}

function InvoiceForm({ assignment, remaining, onClose }: { assignment: Assignment; remaining: number; onClose: () => void }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ number: '', amount: '', description: '' });
  const [error, setError] = useState('');
  const submit = useMutation({
    mutationFn: () =>
      contractorsApi.submitInvoice({ assignmentId: assignment._id, number: form.number, amount: Number(form.amount), description: form.description }),
    onSuccess: () => {
      toast.success('Invoice submitted', 'It goes to the project manager, then the org admin.');
      queryClient.invalidateQueries({ queryKey: ['contractor-me'] });
      onClose();
    },
    onError: (err) => setError(errorMessage(err)),
  });
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    submit.mutate();
  };
  return (
    <Modal
      title={`Invoice · ${assignment.title}`}
      onClose={onClose}
      footer={
        <button className="btn btn--primary" form="invoice-form" disabled={submit.isPending}>
          Submit
        </button>
      }
    >
      <form id="invoice-form" className="stack" onSubmit={onSubmit}>
        <Field label="Invoice number">
          <input value={form.number} onChange={(e) => setForm({ ...form, number: e.target.value })} required minLength={2} />
        </Field>
        <Field label="Amount (₹)" hint={`Up to ${money(remaining)} left on this assignment`}>
          <input type="number" min={1} max={remaining} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} required />
        </Field>
        <Field label="Description">
          <textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </Field>
        {error && <p className="form-error">{error}</p>}
      </form>
    </Modal>
  );
}
