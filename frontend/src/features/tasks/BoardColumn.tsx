import { useDroppable } from '@dnd-kit/core';
import type { Task, TaskStatus } from '../../types';
import { blockers } from './api';
import { TaskCard } from './TaskCard';

interface Props {
  status: TaskStatus;
  title: string;
  tasks: Task[];
  allTasks: Task[];
  canDrag: (task: Task) => boolean;
  onOpen: (task: Task) => void;
}

export function BoardColumn({ status, title, tasks, allTasks, canDrag, onOpen }: Props) {
  const { setNodeRef, isOver } = useDroppable({ id: `col:${status}` });

  return (
    <section className={`column column--${status}${isOver ? ' is-over' : ''}`}>
      <header className="column__head">
        <span>{title}</span>
        <span className="column__count">{tasks.length}</span>
      </header>
      <div ref={setNodeRef} className="column__body">
        {tasks.map((task) => (
          <TaskCard
            key={task._id}
            task={task}
            blockedBy={task.status === 'done' ? 0 : blockers(task, allTasks).length}
            draggable={canDrag(task)}
            onOpen={() => onOpen(task)}
          />
        ))}
        {tasks.length === 0 && <p className="column__empty">Drop tasks here</p>}
      </div>
    </section>
  );
}
