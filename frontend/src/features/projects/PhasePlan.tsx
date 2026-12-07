import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { errorMessage } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { useToast } from '../../components/Toasts';
import { Badge } from '../../components/ui';
import { date, isOverdue, label, refName } from '../../lib/format';
import type { Milestone, Phase, Project } from '../../types';
import { projectsApi } from './api';

/** Phases in order, each with its milestones and their sign-off state. */
export function PhasePlan({ project }: { project: Project }) {
  const { can } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [addingTo, setAddingTo] = useState<string | null>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['project', project._id] });

  const submit = useMutation({
    mutationFn: (m: Milestone) => projectsApi.submitMilestone(m._id),
    onSuccess: (m) => {
      toast.success('Sent for approval', m.title);
      refresh();
    },
    onError: (err) => toast.error("Couldn't submit milestone", errorMessage(err)),
  });

  const setPhaseStatus = useMutation({
    mutationFn: ({ phase, status }: { phase: Phase; status: Phase['status'] }) =>
      projectsApi.updatePhase(project._id, phase._id, { status }),
    onSuccess: refresh,
    onError: (err) => toast.error('Update failed', errorMessage(err)),
  });

  const milestones = project.milestones ?? [];
  const phases = [...project.phases].sort((a, b) => a.order - b.order);

  return (
    <div className="grid grid--2-1">
      <div className="stack">
        {phases.map((phase, index) => {
          const own = milestones.filter((m) => m.phaseId === phase._id);
          return (
            <section key={phase._id} className="card phase">
              <div className="phase__head">
                <span className="phase__index">{index + 1}</span>
                <div className="phase__title">
                  <h3>{phase.name}</h3>
                  <small className="muted">
                    {date(phase.startDate)} – {date(phase.endDate)}
                  </small>
                </div>
                {project.canManage ? (
                  <select
                    className="select--sm"
                    value={phase.status}
                    onChange={(e) => setPhaseStatus.mutate({ phase, status: e.target.value as Phase['status'] })}
                    aria-label={`Status of ${phase.name}`}
                  >
                    <option value="not_started">Not started</option>
                    <option value="in_progress">In progress</option>
                    <option value="completed">Completed</option>
                  </select>
                ) : (
                  <Badge value={phase.status === 'not_started' ? 'open' : phase.status} text={label(phase.status)} />
                )}
              </div>

              <ul className="milestones">
                {own.length === 0 && <li className="muted small">No milestones for this phase.</li>}
                {own.map((m) => {
                  const late = isOverdue(m.dueDate, m.status === 'approved' ? 'done' : 'open');
                  return (
                    <li key={m._id} className="milestone">
                      <span className={`milestone__dot milestone__dot--${m.status}`} aria-hidden />
                      <div className="milestone__text">
                        <span>{m.title}</span>
                        <small className={late ? 'text-danger' : 'muted'}>
                          {m.status === 'approved' ? `Signed off ${date(m.completedAt)}` : `Due ${date(m.dueDate)}${late ? ' · delayed' : ''}`}
                        </small>
                      </div>
                      <Badge value={m.status} text={m.status === 'submitted' ? 'Awaiting sign-off' : undefined} />
                      {can('milestone:submit') && (m.status === 'open' || m.status === 'rejected') && (
                        <button className="btn btn--sm" onClick={() => submit.mutate(m)} disabled={submit.isPending}>
                          Mark complete
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>

              {project.canManage &&
                (addingTo === phase._id ? (
                  <MilestoneForm projectId={project._id} phaseId={phase._id} onDone={() => setAddingTo(null)} />
                ) : (
                  <button className="link" onClick={() => setAddingTo(phase._id)}>
                    + Add milestone
                  </button>
                ))}
            </section>
          );
        })}
        {project.canManage && <AddPhase projectId={project._id} />}
      </div>

      <aside className="stack">
        <section className="card">
          <h3>About</h3>
          <p>{project.description || <span className="muted">No description.</span>}</p>
        </section>
        <section className="card">
          <h3>Team</h3>
          <ul className="list">
            {project.team.map((member) =>
              typeof member === 'string' ? null : (
                <li key={member._id} className="list__row">
                  <span>{member.name}</span>
                  <small className="muted">{member.title ?? label(member.role ?? '')}</small>
                </li>
              ),
            )}
          </ul>
          <p className="muted small">Manager: {refName(project.managerId)}</p>
        </section>
      </aside>
    </div>
  );
}

function MilestoneForm({ projectId, phaseId, onDone }: { projectId: string; phaseId: string; onDone: () => void }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState('');
  const create = useMutation({
    mutationFn: () => projectsApi.addMilestone(projectId, { title, dueDate, phaseId }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['project', projectId] });
      onDone();
    },
    onError: (err) => toast.error("Couldn't add milestone", errorMessage(err)),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    create.mutate();
  };
  return (
    <form className="inline-form" onSubmit={submit}>
      <input placeholder="Milestone" value={title} onChange={(e) => setTitle(e.target.value)} required minLength={3} />
      <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} required />
      <button className="btn btn--sm btn--primary" disabled={create.isPending}>
        Add
      </button>
      <button type="button" className="btn btn--sm btn--ghost" onClick={onDone}>
        Cancel
      </button>
    </form>
  );
}

function AddPhase({ projectId }: { projectId: string }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const add = useMutation({
    mutationFn: () => projectsApi.addPhase(projectId, { name }),
    onSuccess: () => {
      setName('');
      queryClient.invalidateQueries({ queryKey: ['project', projectId] });
    },
  });
  return (
    <form
      className="inline-form"
      onSubmit={(e) => {
        e.preventDefault();
        add.mutate();
      }}
    >
      <input placeholder="New phase name" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} />
      <button className="btn btn--sm" disabled={add.isPending}>
        Add phase
      </button>
    </form>
  );
}
