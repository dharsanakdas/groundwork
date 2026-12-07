import { useDraggable, useDroppable } from '@dnd-kit/core';
import { Avatar, Badge } from '../../components/ui';
import { isOverdue, refName, shortDate } from '../../lib/format';
import type { Task } from '../../types';

interface Props {
  task: Task;
  blockedBy: number;
  onOpen: () => void;
  draggable: boolean;
}

export function TaskCardView({ task, blockedBy, dragging }: { task: Task; blockedBy: number; dragging?: boolean }) {
  const assignee = refName(task.assigneeId);
  const late = isOverdue(task.dueDate, task.status);
  return (
    <div className={`task-card${dragging ? ' is-dragging' : ''}${task.status === 'done' ? ' is-done' : ''}`}>
      <div className="task-card__top">
        <Badge value={task.priority} />
        {task.recurrence !== 'none' && (
          <span className="task-card__repeat" title={`Repeats ${task.recurrence}`}>
            ↻ {task.recurrence}
          </span>
        )}
      </div>
      <p className="task-card__title">{task.title}</p>
      <div className="task-card__meta">
        {task.dueDate && <span className={late ? 'text-danger' : 'muted'}>{late ? 'Overdue · ' : ''}{shortDate(task.dueDate)}</span>}
        {blockedBy > 0 && (
          <span className="task-card__blocked" title="Waiting on prerequisite tasks">
            Blocked by {blockedBy}
          </span>
        )}
        {assignee !== '—' && <Avatar name={assignee} size="sm" />}
      </div>
    </div>
  );
}

export function TaskCard({ task, blockedBy, onOpen, draggable }: Props) {
  const drag = useDraggable({ id: task._id, disabled: !draggable });
  // cards are also drop targets, so a card can be dropped above another one
  const drop = useDroppable({ id: `card:${task._id}` });

  return (
    <div
      ref={(node) => {
        drag.setNodeRef(node);
        drop.setNodeRef(node);
      }}
      className={`task-slot${drop.isOver && !drag.isDragging ? ' is-over' : ''}`}
      style={{ opacity: drag.isDragging ? 0.35 : 1 }}
      onClick={onOpen}
      {...drag.attributes}
      {...drag.listeners}
    >
      <TaskCardView task={task} blockedBy={blockedBy} />
    </div>
  );
}
