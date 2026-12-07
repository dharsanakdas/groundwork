import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { errorMessage } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { Modal } from '../../components/Modal';
import { useToast } from '../../components/Toasts';
import { Field } from '../../components/ui';
import { refId } from '../../lib/format';
import type { Project } from '../../types';
import { projectsApi, usePeople } from './api';

const DEFAULT_PHASES = 'Site preparation, Foundation, Superstructure, MEP & finishing';
const toInput = (d?: string) => (d ? d.slice(0, 10) : '');

export function ProjectForm({ project, onClose, onSaved }: { project?: Project; onClose: () => void; onSaved: (p: Project) => void }) {
  const { user } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { data: managers } = usePeople('project_manager');
  const { data: engineers } = usePeople('site_engineer');

  const [form, setForm] = useState({
    name: project?.name ?? '',
    description: project?.description ?? '',
    address: project?.location?.address ?? '',
    city: project?.location?.city ?? '',
    budget: project ? String(project.budget) : '',
    startDate: toInput(project?.startDate),
    expectedEndDate: toInput(project?.expectedEndDate),
    status: project?.status ?? 'planning',
    managerId: project ? refId(project.managerId) : user?.role === 'project_manager' ? user.id : '',
    team: project ? project.team.map(refId) : ([] as string[]),
    phases: DEFAULT_PHASES,
  });
  const [error, setError] = useState('');
  const update = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  const save = useMutation({
    mutationFn: () => {
      const body = {
        name: form.name,
        description: form.description,
        location: { address: form.address, city: form.city },
        budget: Number(form.budget),
        startDate: form.startDate,
        expectedEndDate: form.expectedEndDate,
        status: form.status,
        managerId: form.managerId || undefined,
        team: form.team,
        ...(!project && {
          phases: form.phases
            .split(',')
            .map((name) => name.trim())
            .filter(Boolean)
            .map((name) => ({ name })),
        }),
      };
      return project ? projectsApi.update(project._id, body) : projectsApi.create(body);
    },
    onSuccess: (saved) => {
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      queryClient.invalidateQueries({ queryKey: ['project', saved._id] });
      toast.success(project ? 'Project updated' : 'Project created', saved.name);
      onSaved(saved);
    },
    onError: (err) => setError(errorMessage(err)),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (form.expectedEndDate && form.startDate && form.expectedEndDate <= form.startDate) {
      setError('Completion date must be after the start date');
      return;
    }
    setError('');
    save.mutate();
  };

  const toggleEngineer = (id: string) =>
    update({ team: form.team.includes(id) ? form.team.filter((t) => t !== id) : [...form.team, id] });

  return (
    <Modal
      title={project ? 'Edit project' : 'New project'}
      onClose={onClose}
      wide
      footer={
        <>
          <button className="btn btn--ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn--primary" form="project-form" disabled={save.isPending}>
            {save.isPending ? 'Saving…' : 'Save'}
          </button>
        </>
      }
    >
      <form id="project-form" className="form-grid" onSubmit={submit}>
        <Field label="Project name">
          <input value={form.name} onChange={(e) => update({ name: e.target.value })} required minLength={3} />
        </Field>
        <Field label="Status">
          <select value={form.status} onChange={(e) => update({ status: e.target.value as Project['status'] })}>
            {['planning', 'active', 'on_hold', 'completed', 'cancelled'].map((s) => (
              <option key={s} value={s}>
                {s.replace('_', ' ')}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Site address">
          <input value={form.address} onChange={(e) => update({ address: e.target.value })} />
        </Field>
        <Field label="City">
          <input value={form.city} onChange={(e) => update({ city: e.target.value })} />
        </Field>
        <Field label="Budget (₹)">
          <input type="number" min={1} value={form.budget} onChange={(e) => update({ budget: e.target.value })} required />
        </Field>
        <Field label="Project manager">
          <select
            value={form.managerId}
            onChange={(e) => update({ managerId: e.target.value })}
            disabled={user?.role === 'project_manager'}
            required
          >
            <option value="">Choose…</option>
            {managers?.map((m) => (
              <option key={m._id} value={m._id}>
                {m.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Start date">
          <input type="date" value={form.startDate} onChange={(e) => update({ startDate: e.target.value })} required />
        </Field>
        <Field label="Expected completion">
          <input type="date" value={form.expectedEndDate} onChange={(e) => update({ expectedEndDate: e.target.value })} required />
        </Field>
        <div className="form-grid__full">
          <Field label="Description">
            <textarea rows={3} value={form.description} onChange={(e) => update({ description: e.target.value })} />
          </Field>
        </div>
        <div className="form-grid__full">
          <span className="field-label">Site engineers on the team</span>
          <div className="checks">
            {engineers?.map((u) => (
              <label key={u._id} className="check">
                <input type="checkbox" checked={form.team.includes(u._id)} onChange={() => toggleEngineer(u._id)} />
                {u.name}
              </label>
            ))}
          </div>
        </div>
        {!project && (
          <div className="form-grid__full">
            <Field label="Phases" hint="Comma separated, in order. Milestones can be added per phase later.">
              <input value={form.phases} onChange={(e) => update({ phases: e.target.value })} />
            </Field>
          </div>
        )}
        {error && <p className="form-error form-grid__full">{error}</p>}
      </form>
    </Modal>
  );
}
