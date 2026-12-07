import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { errorDetails, errorMessage, errorStatus } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { Drawer } from '../../components/Modal';
import { useToast } from '../../components/Toasts';
import { Badge, ErrorNote, Field, Loading } from '../../components/ui';
import { date, label, refId, refName } from '../../lib/format';
import type { Project, Task, TaskDetail } from '../../types';
import { AttachmentList } from '../documents/AttachmentList';
import { blockers, COLUMNS, tasksApi, useTaskUpdate, type Board, type TaskChanges } from './api';
import { CommentThread } from './CommentThread';
import { DependencyPicker } from './DependencyPicker';

type Draft = {
  title: string;
  description: string;
  priority: string;
  assigneeId: string;
  dueDate: string;
  dependsOn: string[];
};

const draftOf = (t: TaskDetail): Draft => ({
  title: t.title,
  description: t.description,
  priority: t.priority,
  assigneeId: refId(t.assigneeId),
  dueDate: t.dueDate ? t.dueDate.slice(0, 10) : '',
  dependsOn: t.dependsOn.map(refId),
});

/** Only the fields the user actually touched, so a save never clobbers unrelated changes. */
function diff(base: Draft, draft: Draft): TaskChanges {
  const changes: TaskChanges = {};
  if (draft.title !== base.title) changes.title = draft.title;
  if (draft.description !== base.description) changes.description = draft.description;
  if (draft.priority !== base.priority) changes.priority = draft.priority;
  if (draft.assigneeId !== base.assigneeId) changes.assigneeId = draft.assigneeId || null;
  if (draft.dueDate !== base.dueDate) changes.dueDate = draft.dueDate || null;
  if (JSON.stringify(draft.dependsOn) !== JSON.stringify(base.dependsOn)) changes.dependsOn = draft.dependsOn;
  return changes;
}

interface Props {
  taskId: string;
  project: Project;
  boardTasks: Task[];
  onClose: () => void;
}

export function TaskDrawer({ taskId, project, boardTasks, onClose }: Props) {
  const { can, is } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { data: task, isLoading, error } = useQuery({ queryKey: ['task', taskId], queryFn: () => tasksApi.get(taskId) });

  const [draft, setDraft] = useState<Draft | null>(null);
  const [base, setBase] = useState<Draft | null>(null);
  const [conflict, setConflict] = useState<Task | null>(null);
  // the version the draft was loaded from; live updates bump the cached task but not this,
  // so saving over someone else's newer edit is detected as a conflict
  const [baseVersion, setBaseVersion] = useState(0);

  // Load the form when the task arrives. A live update from someone else refreshes the form
  // only if there are no unsaved local edits; otherwise the save will surface the conflict.
  const needsReset = base === null;
  useEffect(() => {
    if (task && (!base || !draft || Object.keys(diff(base, draft)).length === 0)) {
      setBase(draftOf(task));
      setDraft(draftOf(task));
      setBaseVersion(task.version);
    }
  }, [task?.version, needsReset]);

  const applySaved = (saved: Task) => {
    queryClient.setQueryData<TaskDetail>(['task', taskId], (old) => old && { ...old, ...saved });
    queryClient.setQueryData<Board>(['board', project._id], (old) =>
      old && { ...old, tasks: old.tasks.map((t) => (t._id === saved._id ? saved : t)) },
    );
    queryClient.invalidateQueries({ queryKey: ['task', taskId] });
  };

  const save = useMutation({
    mutationFn: ({ version, changes }: { version: number; changes: TaskChanges }) => tasksApi.update(taskId, version, changes),
    onSuccess: (saved) => {
      setConflict(null);
      setBase(null);
      applySaved(saved);
      toast.success('Task saved');
    },
    onError: (err) => {
      if (errorStatus(err) === 409) {
        setConflict(errorDetails<{ current: Task }>(err)?.current ?? null);
        return;
      }
      toast.error("Couldn't save", errorMessage(err));
    },
  });

  // status changes go through the same optimistic path as dragging on the board
  const move = useTaskUpdate(project._id);

  const remove = useMutation({
    mutationFn: () => tasksApi.remove(taskId),
    onSuccess: () => {
      queryClient.setQueryData<Board>(['board', project._id], (old) => old && { ...old, tasks: old.tasks.filter((t) => t._id !== taskId) });
      toast.success('Task deleted');
      onClose();
    },
    onError: (err) => toast.error("Couldn't delete", errorMessage(err)),
  });

  if (isLoading || (task && (!draft || !base))) {
    return (
      <Drawer title="Task" onClose={onClose}>
        <Loading />
      </Drawer>
    );
  }
  if (error || !task || !draft || !base) {
    return (
      <Drawer title="Task" onClose={onClose}>
        <ErrorNote message={errorMessage(error, 'Task not found')} />
      </Drawer>
    );
  }

  const editable = can('task:create') && !is('contractor');
  const changes = diff(base, draft);
  const dirty = Object.keys(changes).length > 0;
  const openPrereqs = blockers(task, boardTasks);
  const team = project.team.filter((m) => typeof m !== 'string') as { _id: string; name: string }[];
  const set = (patch: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...patch } : d));

  return (
    <Drawer
      title={
        <>
          <Badge value={task.status} /> <span className="muted small">v{task.version} · updated {date(task.updatedAt)}</span>
        </>
      }
      onClose={onClose}
    >
      {conflict && (
        <div className="conflict">
          <strong>Someone else saved this task while you were editing.</strong>
          <p className="small">
            Theirs: “{conflict.title}”, {label(conflict.priority)} priority, {label(conflict.status)}, due {date(conflict.dueDate)}.
          </p>
          <div className="conflict__actions">
            <button className="btn btn--sm btn--primary" onClick={() => save.mutate({ version: conflict.version, changes })}>
              Keep my changes
            </button>
            <button
              className="btn btn--sm btn--ghost"
              onClick={() => {
                setConflict(null);
                setBase(null);
                queryClient.invalidateQueries({ queryKey: ['task', taskId] });
              }}
            >
              Discard mine, load theirs
            </button>
          </div>
        </div>
      )}

      {editable ? (
        <input className="title-input" value={draft.title} onChange={(e) => set({ title: e.target.value })} aria-label="Title" />
      ) : (
        <h2>{task.title}</h2>
      )}

      <div className="status-row">
        {COLUMNS.map((c) => (
          <button
            key={c.status}
            className={`chip${task.status === c.status ? ' is-active' : ''}`}
            disabled={move.isPending || !can('task:update') || (c.status === 'done' && openPrereqs.length > 0 && task.status !== 'done')}
            title={c.status === 'done' && openPrereqs.length ? 'Blocked by unfinished prerequisites' : undefined}
            onClick={() => {
              if (task.status === c.status) return;
              const latest = boardTasks.find((t) => t._id === task._id) ?? task;
              move.mutate({ task: latest, changes: { status: c.status } });
            }}
          >
            {c.title}
          </button>
        ))}
      </div>
      {openPrereqs.length > 0 && task.status !== 'done' && (
        <p className="note note--warn">Blocked until {openPrereqs.map((t) => `“${t.title}”`).join(', ')} {openPrereqs.length === 1 ? 'is' : 'are'} done.</p>
      )}

      <div className="form-grid">
        <Field label="Priority">
          <select value={draft.priority} onChange={(e) => set({ priority: e.target.value })} disabled={!editable}>
            {['low', 'medium', 'high', 'critical'].map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </Field>
        <Field label="Due date">
          <input type="date" value={draft.dueDate} onChange={(e) => set({ dueDate: e.target.value })} disabled={!editable} />
        </Field>
        <Field label="Assignee">
          <select value={draft.assigneeId} onChange={(e) => set({ assigneeId: e.target.value })} disabled={!editable}>
            <option value="">Unassigned</option>
            {/* keep the current assignee selectable even if they aren't on the team list (e.g. a contractor) */}
            {draft.assigneeId && !team.some((m) => m._id === draft.assigneeId) && (
              <option value={draft.assigneeId}>{refName(task.assigneeId)}</option>
            )}
            {team.map((m) => (
              <option key={m._id} value={m._id}>
                {m.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Repeats">
          <input value={label(task.recurrence)} disabled />
        </Field>
        <div className="form-grid__full">
          <Field label="Description">
            <textarea rows={4} value={draft.description} onChange={(e) => set({ description: e.target.value })} disabled={!editable} />
          </Field>
        </div>
        {editable && (
          <div className="form-grid__full">
            <DependencyPicker tasks={boardTasks} value={draft.dependsOn} onChange={(dependsOn) => set({ dependsOn })} excludeId={task._id} />
          </div>
        )}
      </div>

      {task.dependents.length > 0 && (
        <p className="muted small">
          Unblocks: {task.dependents.map((d) => d.title).join(', ')}
        </p>
      )}

      {editable && (
        <div className="drawer__actions">
          <button className="btn btn--primary" disabled={!dirty || save.isPending} onClick={() => save.mutate({ version: baseVersion, changes })}>
            {save.isPending ? 'Saving…' : 'Save changes'}
          </button>
          {dirty && (
            <button className="btn btn--ghost" onClick={() => setDraft(base)}>
              Reset
            </button>
          )}
          <span className="toolbar__spacer" />
          {can('task:delete') && (
            <button
              className="btn btn--danger btn--sm"
              onClick={() => window.confirm('Delete this task?') && remove.mutate()}
              disabled={remove.isPending}
            >
              Delete
            </button>
          )}
        </div>
      )}

      <AttachmentList projectId={project._id} taskId={task._id} attachments={task.attachments} />
      <CommentThread taskId={task._id} />
    </Drawer>
  );
}
