import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { errorMessage } from '../../api/client';
import { Modal } from '../../components/Modal';
import { useToast } from '../../components/Toasts';
import { Field } from '../../components/ui';
import { money, number, refName } from '../../lib/format';
import type { MaterialRequest } from '../../types';
import { inventoryApi } from './api';

/**
 * Records material leaving the yard against an approved request. Partial issues are fine
 * (a pour may only need half today); the rest stays reserved for this project.
 */
export function IssueMaterialModal({ request, onClose }: { request: MaterialRequest; onClose: () => void }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const remaining = request.quantity - request.consumed;
  const unit = refName(request.materialId, 'unit');
  const [quantity, setQuantity] = useState(String(remaining));
  const [error, setError] = useState('');

  const qty = Number(quantity);
  const valid = Number.isInteger(qty) && qty > 0 && qty <= remaining;

  const issue = useMutation({
    mutationFn: () => inventoryApi.consume(request._id, qty),
    onSuccess: (updated) => {
      toast.success(
        'Issued to site',
        updated.status === 'fulfilled' ? 'Request fully issued.' : `${number(updated.quantity - updated.consumed)} ${unit} still reserved.`,
      );
      queryClient.invalidateQueries({ queryKey: ['material-requests'] });
      queryClient.invalidateQueries({ queryKey: ['materials'] });
      queryClient.invalidateQueries({ queryKey: ['budget'] });
      onClose();
    },
    onError: (err) => setError(errorMessage(err)),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (valid) issue.mutate();
  };

  return (
    <Modal
      title="Issue to site"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn--ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn--primary" form="issue-form" disabled={!valid || issue.isPending}>
            {issue.isPending ? 'Issuing…' : `Issue ${valid ? `${number(qty)} ${unit}` : ''}`}
          </button>
        </>
      }
    >
      <form id="issue-form" className="stack" onSubmit={submit}>
        <p>
          <strong>{refName(request.materialId)}</strong> for {refName(request.projectId)}
        </p>
        <div className="numbers">
          <div>
            <span>Approved</span>
            <strong>
              {number(request.quantity)} {unit}
            </strong>
          </div>
          <div>
            <span>Already issued</span>
            <strong>{number(request.consumed)}</strong>
          </div>
          <div>
            <span>Left to issue</span>
            <strong>{number(remaining)}</strong>
          </div>
        </div>
        <Field label={`Quantity taken to site (${unit})`}>
          <div className="inline-form inline-form--flush">
            <input
              type="number"
              min={1}
              max={remaining}
              step={1}
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              autoFocus
              required
            />
            {qty !== remaining && (
              <button type="button" className="btn btn--sm btn--ghost" onClick={() => setQuantity(String(remaining))}>
                All {number(remaining)}
              </button>
            )}
          </div>
        </Field>
        {quantity !== '' && !valid && <p className="form-error">Enter a whole number between 1 and {number(remaining)}.</p>}
        {valid && (
          <p className="muted small">
            {money(qty * request.unitCost)} will be booked to the project as material cost
            {qty < remaining ? `, and ${number(remaining - qty)} ${unit} stay reserved for later.` : '.'}
          </p>
        )}
        {error && <p className="form-error">{error}</p>}
      </form>
    </Modal>
  );
}
