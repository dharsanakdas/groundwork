import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { cleanParams, errorDetails, errorMessage, errorStatus, http } from '../../api/client';
import { useToast } from '../../components/Toasts';
import { label } from '../../lib/format';
import type { Comment, Page, Phase, Task, TaskDetail, TaskStatus } from '../../types';

export const COLUMNS: { status: TaskStatus; title: string }[] = [
  { status: 'todo', title: 'To do' },
  { status: 'in_progress', title: 'In progress' },
  { status: 'review', title: 'In review' },
  { status: 'done', title: 'Done' },
];

export interface Board {
  project: { _id: string; name: string; phases: Phase[] };
  tasks: Task[];
}

export type TaskChanges = Partial<{
  title: string;
  description: string;
  status: TaskStatus;
  priority: string;
  assigneeId: string | null;
  dueDate: string | null;
  dependsOn: string[];
  phaseId: string;
  recurrence: string;
  order: number;
}>;

export const tasksApi = {
  board: async (projectId: string) => (await http.get<Board>(`/tasks/board/${projectId}`)).data,
  list: async (params: Record<string, unknown>) => (await http.get<Page<Task>>('/tasks', { params: cleanParams(params) })).data,
  get: async (id: string) => (await http.get<TaskDetail>(`/tasks/${id}`)).data,
  create: async (body: TaskChanges & { projectId: string }) => (await http.post<Task>('/tasks', body)).data,
  update: async (id: string, version: number, changes: TaskChanges) =>
    (await http.patch<Task>(`/tasks/${id}`, { version, ...changes })).data,
  remove: async (id: string) => http.delete(`/tasks/${id}`),
  comments: async (id: string) => (await http.get<{ data: Comment[] }>(`/tasks/${id}/comments`)).data,
  comment: async (id: string, body: string) => (await http.post<Comment>(`/tasks/${id}/comments`, { body })).data,
};

export function useBoard(projectId: string) {
  return useQuery({ queryKey: ['board', projectId], queryFn: () => tasksApi.board(projectId) });
}

/** Thrown when the server had a newer version and we decided not to auto-merge. */
export class TaskConflict extends Error {
  constructor(public current: Task) {
    super('conflict');
  }
}

const replaceTask = (board: Board | undefined, task: Task): Board | undefined =>
  board && {
    ...board,
    tasks: board.tasks.map((t) => (t._id === task._id && t.version <= task.version ? task : t)),
  };

/**
 * Board moves are optimistic: the card jumps immediately and rolls back if the server says no.
 *
 * On a 409 we look at what the other person changed. If they didn't touch the fields we're
 * changing (they edited the priority while we dragged the card), we replay our change on top
 * of their version. If they did (they also moved it), theirs wins and we show what happened,
 * rather than silently overwriting a colleague.
 */
export function useTaskUpdate(projectId: string) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const key = ['board', projectId];

  return useMutation({
    mutationFn: async ({ task, changes }: { task: Task; changes: TaskChanges }) => {
      try {
        return await tasksApi.update(task._id, task.version, changes);
      } catch (err) {
        if (errorStatus(err) !== 409) throw err;
        const current = errorDetails<{ current: Task }>(err)?.current;
        if (!current) throw err;
        const untouched = (Object.keys(changes) as (keyof TaskChanges)[]).every(
          (field) => field === 'order' || JSON.stringify(current[field as keyof Task]) === JSON.stringify(task[field as keyof Task]),
        );
        if (untouched) return tasksApi.update(task._id, current.version, changes);
        throw new TaskConflict(current);
      }
    },
    onMutate: async ({ task, changes }) => {
      await queryClient.cancelQueries({ queryKey: key });
      queryClient.setQueryData<Board>(key, (old) =>
        old && { ...old, tasks: old.tasks.map((t) => (t._id === task._id ? ({ ...t, ...changes } as Task) : t)) },
      );
    },
    onError: (err, vars) => {
      if (err instanceof TaskConflict) {
        queryClient.setQueryData<Board>(key, (old) => replaceTask(old, err.current));
        toast.error('Someone else just changed this task', `It is now in "${label(err.current.status)}". Your move was not applied.`);
        return;
      }
      // put back only the card we moved; other cards may have changed live meanwhile
      queryClient.setQueryData<Board>(key, (old) =>
        old && { ...old, tasks: old.tasks.map((t) => (t._id === vars.task._id ? vars.task : t)) },
      );
      toast.error("Couldn't update the task", errorMessage(err));
    },
    onSuccess: (saved) => {
      queryClient.setQueryData<Board>(key, (old) => replaceTask(old, saved));
      queryClient.invalidateQueries({ queryKey: ['task', saved._id] });
    },
  });
}

/** Done is only allowed once every prerequisite is done. Mirrors the server rule for instant feedback. */
export function blockers(task: Task, all: Task[]) {
  return task.dependsOn
    .map((d) => all.find((t) => t._id === (typeof d === 'string' ? d : d._id)))
    .filter((t): t is Task => !!t && t.status !== 'done');
}
