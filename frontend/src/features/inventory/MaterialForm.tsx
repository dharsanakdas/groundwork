import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { errorMessage } from '../../api/client';
import { Modal } from '../../components/Modal';
import { useToast } from '../../components/Toasts';
import { Field } from '../../components/ui';
import { label } from '../../lib/format';
import { inventoryApi, MATERIAL_CATEGORIES } from './api';

export function MaterialForm({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ sku: '', name: '', category: 'cement', unit: '', unitCost: '', quantity: '0', reorderLevel: '0' });
  const [error, setError] = useState('');
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  const create = useMutation({
    mutationFn: () =>
      inventoryApi.createMaterial({
        ...form,
        unitCost: Number(form.unitCost),
        quantity: Number(form.quantity),
        reorderLevel: Number(form.reorderLevel),
      }),
    onSuccess: (m) => {
      toast.success('Material added', m.name);
      queryClient.invalidateQueries({ queryKey: ['materials'] });
      onClose();
    },
    onError: (err) => setError(errorMessage(err)),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    create.mutate();
  };

  return (
    <Modal
      title="Add material"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn--ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn--primary" form="material-form" disabled={create.isPending}>
            Add
          </button>
        </>
      }
    >
      <form id="material-form" className="form-grid" onSubmit={submit}>
        <Field label="SKU">
          <input value={form.sku} onChange={(e) => set({ sku: e.target.value })} required minLength={2} />
        </Field>
        <Field label="Category">
          <select value={form.category} onChange={(e) => set({ category: e.target.value })}>
            {MATERIAL_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {label(c)}
              </option>
            ))}
          </select>
        </Field>
        <div className="form-grid__full">
          <Field label="Name">
            <input value={form.name} onChange={(e) => set({ name: e.target.value })} required minLength={2} />
          </Field>
        </div>
        <Field label="Unit" hint="bag, tonne, cu.m, nos…">
          <input value={form.unit} onChange={(e) => set({ unit: e.target.value })} required />
        </Field>
        <Field label="Unit cost (₹)">
          <input type="number" min={0} value={form.unitCost} onChange={(e) => set({ unitCost: e.target.value })} required />
        </Field>
        <Field label="Opening stock">
          <input type="number" min={0} value={form.quantity} onChange={(e) => set({ quantity: e.target.value })} />
        </Field>
        <Field label="Reorder level">
          <input type="number" min={0} value={form.reorderLevel} onChange={(e) => set({ reorderLevel: e.target.value })} />
        </Field>
        {error && <p className="form-error form-grid__full">{error}</p>}
      </form>
    </Modal>
  );
}
