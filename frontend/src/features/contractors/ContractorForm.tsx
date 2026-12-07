import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { errorMessage } from '../../api/client';
import { Modal } from '../../components/Modal';
import { useToast } from '../../components/Toasts';
import { Field } from '../../components/ui';
import { label } from '../../lib/format';
import type { Contractor } from '../../types';
import { contractorsApi, TRADES } from './api';

export function ContractorForm({ contractor, onClose }: { contractor?: Contractor; onClose: () => void }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    companyName: contractor?.companyName ?? '',
    contactName: contractor?.contactName ?? '',
    email: contractor?.email ?? '',
    phone: contractor?.phone ?? '',
    trade: contractor?.trade ?? 'civil',
    licenseNo: contractor?.licenseNo ?? '',
    rating: contractor ? String(contractor.rating) : '',
    status: contractor?.status ?? 'active',
    password: '',
  });
  const [error, setError] = useState('');
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  const save = useMutation({
    mutationFn: () => {
      const { password, rating, ...rest } = form;
      const body = { ...rest, ...(rating && { rating: Number(rating) }), ...(!contractor && password && { password }) };
      return contractor ? contractorsApi.update(contractor._id, body) : contractorsApi.create(body);
    },
    onSuccess: (c) => {
      toast.success(contractor ? 'Contractor updated' : 'Contractor added', c.companyName);
      queryClient.invalidateQueries({ queryKey: ['contractors'] });
      queryClient.invalidateQueries({ queryKey: ['contractor', c._id] });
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
      title={contractor ? 'Edit contractor' : 'Add contractor'}
      onClose={onClose}
      wide
      footer={
        <>
          <button className="btn btn--ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn--primary" form="contractor-form" disabled={save.isPending}>
            Save
          </button>
        </>
      }
    >
      <form id="contractor-form" className="form-grid" onSubmit={submit}>
        <Field label="Company">
          <input value={form.companyName} onChange={(e) => set({ companyName: e.target.value })} required minLength={2} />
        </Field>
        <Field label="Trade">
          <select value={form.trade} onChange={(e) => set({ trade: e.target.value })}>
            {TRADES.map((t) => (
              <option key={t} value={t}>
                {label(t)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Contact person">
          <input value={form.contactName} onChange={(e) => set({ contactName: e.target.value })} required minLength={2} />
        </Field>
        <Field label="Email">
          <input type="email" value={form.email} onChange={(e) => set({ email: e.target.value })} required />
        </Field>
        <Field label="Phone">
          <input value={form.phone} onChange={(e) => set({ phone: e.target.value })} />
        </Field>
        <Field label="License no.">
          <input value={form.licenseNo} onChange={(e) => set({ licenseNo: e.target.value })} />
        </Field>
        <Field label="Rating (0–5)">
          <input type="number" min={0} max={5} step={0.1} value={form.rating} onChange={(e) => set({ rating: e.target.value })} />
        </Field>
        <Field label="Status">
          <select value={form.status} onChange={(e) => set({ status: e.target.value as Contractor['status'] })}>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </Field>
        {!contractor && (
          <div className="form-grid__full">
            <Field label="Portal password (optional)" hint="Creates a login for the contact person with the email above. They only see their own assignments and invoices.">
              <input type="password" value={form.password} onChange={(e) => set({ password: e.target.value })} minLength={8} autoComplete="new-password" />
            </Field>
          </div>
        )}
        {error && <p className="form-error form-grid__full">{error}</p>}
      </form>
    </Modal>
  );
}
