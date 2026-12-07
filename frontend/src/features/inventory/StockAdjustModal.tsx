import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { errorMessage } from '../../api/client';
import { Modal } from '../../components/Modal';
import { useToast } from '../../components/Toasts';
import { Field } from '../../components/ui';
import { number } from '../../lib/format';
import type { Material } from '../../types';
import { inventoryApi } from './api';

export function StockAdjustModal({ material, onClose }: { material: Material; onClose: () => void }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [direction, setDirection] = useState<'in' | 'out'>('in');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  const delta = (direction === 'in' ? 1 : -1) * (Number(amount) || 0);

  const adjust = useMutation({
    mutationFn: () => inventoryApi.adjust(material._id, delta, reason),
    onSuccess: (m) => {
      toast.success('Stock updated', `${m.name}: ${number(m.quantity)} ${m.unit} on hand`);
      queryClient.invalidateQueries({ queryKey: ['materials'] });
      queryClient.invalidateQueries({ queryKey: ['movements', material._id] });
      onClose();
    },
    onError: (err) => setError(errorMessage(err)),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError('');
    adjust.mutate();
  };

  return (
    <Modal
      title={`Adjust stock · ${material.name}`}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn--ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn--primary" form="adjust-form" disabled={!delta || adjust.isPending}>
            Save
          </button>
        </>
      }
    >
      <form id="adjust-form" className="stack" onSubmit={submit}>
        <div className="numbers">
          <div>
            <span>On hand</span>
            <strong>{number(material.quantity)}</strong>
          </div>
          <div>
            <span>Reserved</span>
            <strong>{number(material.reserved)}</strong>
          </div>
          <div>
            <span>Available</span>
            <strong>{number(material.available)}</strong>
          </div>
        </div>
        <div className="segmented">
          <button type="button" className={direction === 'in' ? 'is-active' : undefined} onClick={() => setDirection('in')}>
            Received
          </button>
          <button type="button" className={direction === 'out' ? 'is-active' : undefined} onClick={() => setDirection('out')}>
            Write off
          </button>
        </div>
        <Field label={`Quantity (${material.unit})`} hint={direction === 'out' ? `At most ${number(material.available)}; reserved stock can't be written off.` : undefined}>
          <input type="number" min={1} step={1} value={amount} onChange={(e) => setAmount(e.target.value)} required />
        </Field>
        <Field label="Reason">
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={direction === 'in' ? 'e.g. Delivery from supplier, challan #4471' : 'e.g. Bags damaged in rain'}
            required
            minLength={3}
          />
        </Field>
        {error && <p className="form-error">{error}</p>}
      </form>
    </Modal>
  );
}
