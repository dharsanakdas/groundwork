import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { errorMessage } from '../../api/client';
import { Modal } from '../../components/Modal';
import { useToast } from '../../components/Toasts';
import { Field } from '../../components/ui';
import { useProjectOptions } from '../projects/api';
import { budgetApi } from './api';

export function ExpenseForm({ projectId, onClose }: { projectId?: string; onClose: () => void }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const { data: projects } = useProjectOptions();
  const [form, setForm] = useState({
    projectId: projectId ?? '',
    category: 'labour',
    amount: '',
    description: '',
    incurredOn: new Date().toISOString().slice(0, 10),
  });
  const [error, setError] = useState('');

  const save = useMutation({
    mutationFn: () => budgetApi.addExpense({ ...form, amount: Number(form.amount) }),
    onSuccess: () => {
      toast.success('Expense recorded');
      queryClient.invalidateQueries({ queryKey: ['expenses'] });
      queryClient.invalidateQueries({ queryKey: ['budget'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['project', form.projectId] });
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
      title="Record expense"
      onClose={onClose}
      footer={
        <button className="btn btn--primary" form="expense-form" disabled={save.isPending}>
          Save
        </button>
      }
    >
      <form id="expense-form" className="stack" onSubmit={submit}>
        <Field label="Project">
          <select value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value })} required disabled={!!projectId}>
            <option value="">Choose…</option>
            {projects?.map((p) => (
              <option key={p._id} value={p._id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Category" hint="Material and contractor costs are recorded automatically from issues and approved invoices.">
          <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
            <option value="labour">Labour</option>
            <option value="equipment">Equipment</option>
            <option value="permits">Permits</option>
            <option value="other">Other</option>
          </select>
        </Field>
        <Field label="Amount (₹)">
          <input type="number" min={1} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} required />
        </Field>
        <Field label="Description">
          <input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} required minLength={3} />
        </Field>
        <Field label="Date">
          <input type="date" value={form.incurredOn} onChange={(e) => setForm({ ...form, incurredOn: e.target.value })} />
        </Field>
        {error && <p className="form-error">{error}</p>}
      </form>
    </Modal>
  );
}
