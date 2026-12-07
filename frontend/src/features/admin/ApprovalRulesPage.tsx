import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { errorMessage, http } from '../../api/client';
import { useToast } from '../../components/Toasts';
import { Loading, PageHeader } from '../../components/ui';
import { money, ROLE_NAMES } from '../../lib/format';
import type { Organization, Role } from '../../types';
import { TYPE_LABEL } from '../approvals/api';

type Rules = Organization['approvalRules'];
const TYPES = ['material_request', 'invoice', 'milestone'] as const;
const REVIEWERS: Role[] = ['project_manager', 'org_admin'];

/** Configurable approval chains: which roles sign off, in what order, and above which amount. */
export function ApprovalRulesPage() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const { data: org } = useQuery({
    queryKey: ['organization', 'current'],
    queryFn: async () => (await http.get<Organization>('/organizations/current')).data,
  });
  const [rules, setRules] = useState<Rules | null>(null);
  useEffect(() => {
    if (org) setRules(org.approvalRules);
  }, [org]);

  const save = useMutation({
    mutationFn: () => http.put('/organizations/current/approval-rules', rules),
    onSuccess: () => {
      toast.success('Approval rules saved', 'They apply to requests submitted from now on.');
      queryClient.invalidateQueries({ queryKey: ['organization', 'current'] });
    },
    onError: (err) => toast.error("Couldn't save", errorMessage(err)),
  });

  if (!rules) return <Loading />;

  const setStage = (type: string, index: number, patch: Partial<Rules[string][number]>) =>
    setRules((r) => r && { ...r, [type]: r[type].map((s, i) => (i === index ? { ...s, ...patch } : s)) });

  return (
    <>
      <PageHeader
        title="Approval rules"
        subtitle="Stages run in order. A stage with a minimum amount is skipped for smaller requests. Requests already in progress keep their original chain."
        actions={
          <button className="btn btn--primary" onClick={() => save.mutate()} disabled={save.isPending}>
            Save rules
          </button>
        }
      />
      <div className="stack">
        {TYPES.map((type) => (
          <section key={type} className="card">
            <h3>{TYPE_LABEL[type]}</h3>
            <ol className="rule-list">
              {rules[type].map((stage, i) => (
                <li key={i} className="rule">
                  <span className="rule__step">Step {i + 1}</span>
                  <select value={stage.role} onChange={(e) => setStage(type, i, { role: e.target.value as Role })} aria-label="Reviewer role">
                    {REVIEWERS.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_NAMES[r]}
                      </option>
                    ))}
                  </select>
                  {type !== 'milestone' && (
                    <label className="rule__amount">
                      only when amount ≥ ₹
                      <input
                        type="number"
                        min={0}
                        value={stage.minAmount ?? 0}
                        onChange={(e) => setStage(type, i, { minAmount: Number(e.target.value) })}
                      />
                      <small className="muted">{stage.minAmount ? money(stage.minAmount) : 'always'}</small>
                    </label>
                  )}
                  <button
                    className="link link--danger"
                    disabled={rules[type].length === 1}
                    onClick={() => setRules((r) => r && { ...r, [type]: r[type].filter((_, j) => j !== i) })}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ol>
            {rules[type].length < 4 && (
              <button className="link" onClick={() => setRules((r) => r && { ...r, [type]: [...r[type], { role: 'org_admin', minAmount: 0 }] })}>
                + Add step
              </button>
            )}
          </section>
        ))}
      </div>
    </>
  );
}
