import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState, type FormEvent } from 'react';
import { errorDetails, errorMessage, errorStatus } from '../../api/client';
import { Modal } from '../../components/Modal';
import { useToast } from '../../components/Toasts';
import { Field } from '../../components/ui';
import { money, number } from '../../lib/format';
import { useProjectOptions } from '../projects/api';
import { inventoryApi } from './api';

// crypto.randomUUID only exists on https/localhost; the app may be opened over a LAN IP
function newRequestId() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

interface Props {
  projectId?: string;
  materialId?: string;
  onClose: () => void;
}

export function RequestMaterialModal({ projectId, materialId, onClose }: Props) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const { data: projects } = useProjectOptions();
  const { data: materials } = useQuery({
    queryKey: ['materials', 'options'],
    queryFn: async () => (await inventoryApi.materials({ limit: 100, sort: 'name' })).data,
  });

  const [form, setForm] = useState({ projectId: projectId ?? '', materialId: materialId ?? '', quantity: '', neededBy: '', note: '' });
  const [error, setError] = useState('');
  // one id per form: a double click or a retried request is recognised by the server as the same submission
  const clientRequestId = useMemo(newRequestId, []);
  const material = materials?.find((m) => m._id === form.materialId);
  const qty = Number(form.quantity) || 0;

  const submit = useMutation({
    mutationFn: () =>
      inventoryApi.request({
        projectId: form.projectId,
        materialId: form.materialId,
        quantity: qty,
        neededBy: form.neededBy || undefined,
        note: form.note || undefined,
        clientRequestId,
      }),
    onSuccess: () => {
      toast.success('Request sent', 'Stock is held for you until a manager decides.');
      queryClient.invalidateQueries({ queryKey: ['material-requests'] });
      queryClient.invalidateQueries({ queryKey: ['materials'] });
      onClose();
    },
    onError: (err) => {
      if (errorStatus(err) === 409) {
        // someone else took the stock between page load and submit
        const available = errorDetails<{ available: number }>(err)?.available;
        queryClient.invalidateQueries({ queryKey: ['materials'] });
        setError(`${errorMessage(err)}${available !== undefined ? '. The available amount has been refreshed.' : ''}`);
        return;
      }
      setError(errorMessage(err));
    },
  });

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError('');
    submit.mutate();
  };

  return (
    <Modal
      title="Request material"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn--ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn--primary" form="request-form" disabled={submit.isPending || !qty}>
            {submit.isPending ? 'Sending…' : 'Send request'}
          </button>
        </>
      }
    >
      <form id="request-form" className="stack" onSubmit={onSubmit}>
        <Field label="Project">
          <select value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value })} required disabled={!!projectId}>
            <option value="">Choose…</option>
            {projects?.map((p) => (
              <option key={p._id} value={p._id}>
                {p.code} · {p.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Material">
          <select value={form.materialId} onChange={(e) => setForm({ ...form, materialId: e.target.value })} required>
            <option value="">Choose…</option>
            {materials?.map((m) => (
              <option key={m._id} value={m._id} disabled={m.available <= 0}>
                {m.name} — {number(m.available)} {m.unit} available
              </option>
            ))}
          </select>
        </Field>
        <Field
          label={`Quantity${material ? ` (${material.unit})` : ''}`}
          hint={material ? `${number(material.available)} available · ${money(material.unitCost)} per ${material.unit}` : undefined}
        >
          <input type="number" min={1} step={1} value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} required />
        </Field>
        {material && qty > material.available && (
          <p className="note note--warn">More than what's in stock right now. The request will be refused unless stock arrives first.</p>
        )}
        {material && qty > 0 && <p className="muted small">Estimated value {money(qty * material.unitCost)}</p>}
        <Field label="Needed by">
          <input type="date" value={form.neededBy} onChange={(e) => setForm({ ...form, neededBy: e.target.value })} />
        </Field>
        <Field label="Note">
          <textarea rows={2} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} maxLength={500} />
        </Field>
        {error && <p className="form-error">{error}</p>}
      </form>
    </Modal>
  );
}
