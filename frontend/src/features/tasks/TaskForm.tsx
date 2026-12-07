import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { errorMessage } from '../../api/client';
import { Modal } from '../../components/Modal';
import { useToast } from '../../components/Toasts';
import { Field } from '../../components/ui';
import type { Project, Task } from '../../types';
import { tasksApi, type Board } from './api';
import { DependencyPicker } from './DependencyPicker';

export function TaskForm({ project, boardTasks, onClose }: { project: Project; boardTasks: Task[]; onClose: () => void }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    title: '',
    description: '',
    priority: 'medium',
    assigneeId: '',
    dueDate: '',
    phaseId: project.phases.find((p) => p.status === 'in_progress')?._id ?? '',
    recurrence: 'none',
    dependsOn: [] as string[],
  });
  const [error, setError] = useState('');
  const update = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  const create = useMutation({
    mutationFn: () =>
      tasksApi.create({
        projectId: project._id,
        title: form.title,
        description: form.description,
        priority: form.priority,
        assigneeId: form.assigneeId || null,
        dueDate: form.dueDate || null,
        phaseId: form.phaseId || undefined,
        recurrence: form.recurrence,
        dependsOn: form.dependsOn,
      }),
    onSuccess: (task) => {
      // the socket event will also arrive; the version check makes the double write harmless
      queryClient.setQueryData<Board>(['board', project._id], (old) =>
        old && !old.tasks.some((t) => t._id === task._id) ? { ...old, tasks: [...old.tasks, task] } : old,
      );
      toast.success('Task created', task.title);
      onClose();
    },
    onError: (err) => setError(errorMessage(err)),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError('');
    create.mutate();
  };

  const team = project.team.filter((m) => typeof m !== 'string') as { _id: string; name: string }[];

  return (
    <Modal
      title="New task"
      onClose={onClose}
      wide
      footer={
        <>
          <button className="btn btn--ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn--primary" form="task-form" disabled={create.isPending}>
            {create.isPending ? 'Creating…' : 'Create task'}
          </button>
        </>
      }
    >
      <form id="task-form" className="form-grid" onSubmit={submit}>
        <div className="form-grid__full">
          <Field label="Title">
            <input value={form.title} onChange={(e) => update({ title: e.target.value })} required minLength={3} autoFocus />
          </Field>
        </div>
        <div className="form-grid__full">
          <Field label="Description">
            <textarea rows={3} value={form.description} onChange={(e) => update({ description: e.target.value })} />
          </Field>
        </div>
        <Field label="Priority">
          <select value={form.priority} onChange={(e) => update({ priority: e.target.value })}>
            {['low', 'medium', 'high', 'critical'].map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </Field>
        <Field label="Assignee">
          <select value={form.assigneeId} onChange={(e) => update({ assigneeId: e.target.value })}>
            <option value="">Unassigned</option>
            {team.map((m) => (
              <option key={m._id} value={m._id}>
                {m.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Due date">
          <input type="date" value={form.dueDate} onChange={(e) => update({ dueDate: e.target.value })} />
        </Field>
        <Field label="Phase">
          <select value={form.phaseId} onChange={(e) => update({ phaseId: e.target.value })}>
            <option value="">No phase</option>
            {project.phases.map((p) => (
              <option key={p._id} value={p._id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Repeats" hint="Recurring tasks create the next one when completed">
          <select value={form.recurrence} onChange={(e) => update({ recurrence: e.target.value })}>
            <option value="none">Does not repeat</option>
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
            <option value="monthly">Monthly</option>
          </select>
        </Field>
        <div className="form-grid__full">
          <DependencyPicker tasks={boardTasks} value={form.dependsOn} onChange={(dependsOn) => update({ dependsOn })} />
        </div>
        {error && <p className="form-error form-grid__full">{error}</p>}
      </form>
    </Modal>
  );
}
