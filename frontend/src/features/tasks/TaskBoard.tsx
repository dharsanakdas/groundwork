import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { errorMessage } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { useToast } from '../../components/Toasts';
import { ErrorNote, Loading } from '../../components/ui';
import { refId } from '../../lib/format';
import type { Project, Task, TaskStatus } from '../../types';
import { blockers, COLUMNS, useBoard, useTaskUpdate } from './api';
import { BoardColumn } from './BoardColumn';
import { TaskCardView } from './TaskCard';
import { TaskDrawer } from './TaskDrawer';
import { TaskForm } from './TaskForm';

/** Position between two neighbours; only the moved card is written. */
function orderBetween(before?: number, after?: number) {
  if (before === undefined && after === undefined) return 1000;
  if (before === undefined) return after! - 1000;
  if (after === undefined) return before + 1000;
  return (before + after) / 2;
}

export function TaskBoard({ project }: { project: Project }) {
  const { user, can } = useAuth();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const openTaskId = params.get('task');
  const [creating, setCreating] = useState(false);
  const [dragging, setDragging] = useState<Task | null>(null);
  const [filters, setFilters] = useState({ q: '', assignee: '', priority: '' });

  const { data, isLoading, error } = useBoard(project._id);
  const update = useTaskUpdate(project._id);

  const sensors = useSensors(
    // a small distance threshold so clicking a card still opens it
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor),
  );

  const all = data?.tasks ?? [];
  const visible = useMemo(() => {
    const q = filters.q.toLowerCase();
    return all.filter(
      (t) =>
        (!q || t.title.toLowerCase().includes(q)) &&
        (!filters.assignee || refId(t.assigneeId) === filters.assignee) &&
        (!filters.priority || t.priority === filters.priority),
    );
  }, [all, filters]);

  const byStatus = (status: TaskStatus) => visible.filter((t) => t.status === status).sort((a, b) => a.order - b.order);

  const assignees = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of all) if (t.assigneeId && typeof t.assigneeId !== 'string') map.set(t.assigneeId._id, t.assigneeId.name);
    return [...map.entries()];
  }, [all]);

  const canDrag = (task: Task) =>
    can('task:update') && (user?.role !== 'contractor' || refId(task.assigneeId) === user.id);

  const onDragStart = (e: DragStartEvent) => setDragging(all.find((t) => t._id === e.active.id) ?? null);

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    setDragging(null);
    const task = all.find((t) => t._id === active.id);
    if (!task || !over) return;

    const overId = String(over.id);
    let status: TaskStatus;
    let beforeId: string | null = null;
    if (overId.startsWith('col:')) {
      status = overId.slice(4) as TaskStatus;
    } else {
      const target = all.find((t) => t._id === overId.slice(5));
      if (!target || target._id === task._id) return;
      status = target.status;
      beforeId = target._id;
    }

    if (status === 'done' && task.status !== 'done') {
      const open = blockers(task, all);
      if (open.length) {
        toast.error('This task is blocked', `Finish ${open.map((t) => `"${t.title}"`).join(', ')} first.`);
        return;
      }
    }

    const column = all.filter((t) => t.status === status && t._id !== task._id).sort((a, b) => a.order - b.order);
    const index = beforeId ? column.findIndex((t) => t._id === beforeId) : column.length;
    const order = orderBetween(column[index - 1]?.order, column[index]?.order);
    if (status === task.status && order === task.order) return;

    update.mutate({ task, changes: status === task.status ? { order } : { status, order } });
  };

  if (isLoading) return <Loading />;
  if (error) return <ErrorNote message={errorMessage(error)} />;

  return (
    <>
      <div className="toolbar">
        <input
          className="search"
          type="search"
          placeholder="Filter cards"
          value={filters.q}
          onChange={(e) => setFilters((f) => ({ ...f, q: e.target.value }))}
        />
        <select value={filters.assignee} onChange={(e) => setFilters((f) => ({ ...f, assignee: e.target.value }))} aria-label="Assignee">
          <option value="">Anyone</option>
          {assignees.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
        <select value={filters.priority} onChange={(e) => setFilters((f) => ({ ...f, priority: e.target.value }))} aria-label="Priority">
          <option value="">Any priority</option>
          {['critical', 'high', 'medium', 'low'].map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <span className="toolbar__spacer" />
        {can('task:create') && (
          <button className="btn btn--primary" onClick={() => setCreating(true)}>
            New task
          </button>
        )}
      </div>

      <DndContext sensors={sensors} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setDragging(null)}>
        <div className="board">
          {COLUMNS.map((c) => (
            <BoardColumn
              key={c.status}
              status={c.status}
              title={c.title}
              tasks={byStatus(c.status)}
              allTasks={all}
              canDrag={canDrag}
              onOpen={(t) => setParams((p) => ({ ...Object.fromEntries(p), task: t._id }), { replace: true })}
            />
          ))}
        </div>
        <DragOverlay dropAnimation={null}>
          {dragging && <TaskCardView task={dragging} blockedBy={blockers(dragging, all).length} dragging />}
        </DragOverlay>
      </DndContext>

      {openTaskId && (
        <TaskDrawer
          key={openTaskId}
          taskId={openTaskId}
          project={project}
          boardTasks={all}
          onClose={() =>
            setParams(
              (p) => {
                const next = new URLSearchParams(p);
                next.delete('task');
                return next;
              },
              { replace: true },
            )
          }
        />
      )}
      {creating && <TaskForm project={project} boardTasks={all} onClose={() => setCreating(false)} />}
    </>
  );
}
