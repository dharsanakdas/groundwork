import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { refId } from '../lib/format';
import type { ActivityEntry, Comment, Page, Task } from '../types';
import { useRealtime } from './RealtimeProvider';

interface Presence {
  id: string;
  name: string;
  role: string;
}

interface BoardData {
  project: unknown;
  tasks: Task[];
}

/**
 * Keeps a project's cached data in step with what other people do.
 * Incoming tasks carry a version; an event older than what we already have (our own
 * optimistic write, or an event replayed after reconnect) is ignored, so the merge is safe
 * to apply in any order.
 */
export function useProjectChannel(projectId: string | undefined) {
  const { socket } = useRealtime();
  const { user } = useAuth();
  const contractorId = user?.role === 'contractor' ? user.id : null;
  const queryClient = useQueryClient();
  const [viewers, setViewers] = useState<Presence[]>([]);

  useEffect(() => {
    if (!socket || !projectId) return;

    const join = () => socket.emit('project:join', projectId);
    join();
    socket.on('connect', join); // rooms are lost when a session can't be recovered

    const boardKey = ['board', projectId];
    const upsert = (incoming: Task) =>
      queryClient.setQueryData<BoardData>(boardKey, (old) => {
        if (!old) return old;
        const existing = old.tasks.find((t) => t._id === incoming._id);
        if (existing && existing.version > incoming.version) return old;
        // contractors only ever see their own cards
        if (contractorId && refId(incoming.assigneeId) !== contractorId) {
          return existing ? { ...old, tasks: old.tasks.filter((t) => t._id !== incoming._id) } : old;
        }
        return {
          ...old,
          tasks: existing ? old.tasks.map((t) => (t._id === incoming._id ? incoming : t)) : [...old.tasks, incoming],
        };
      });

    const onTask = (task: Task) => {
      upsert(task);
      queryClient.setQueryData(['task', task._id], (old: Task | undefined) =>
        old && old.version > task.version ? old : old ? { ...old, ...task } : old,
      );
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
    };
    const onDeleted = ({ _id }: { _id: string }) => {
      queryClient.setQueryData<BoardData>(boardKey, (old) => old && { ...old, tasks: old.tasks.filter((t) => t._id !== _id) });
      queryClient.removeQueries({ queryKey: ['task', _id] });
    };
    const onComment = (comment: Comment) =>
      queryClient.setQueryData<{ data: Comment[] }>(['comments', comment.taskId], (old) => {
        if (!old) return old;
        if (old.data.some((c) => c._id === comment._id)) return old;
        // drop the optimistic placeholder with the same text, if it's ours
        const withoutPending = old.data.filter((c) => !(c.pending && c.body === comment.body));
        return { data: [...withoutPending, comment] };
      });
    const onActivity = (entry: ActivityEntry) =>
      queryClient.setQueryData<Page<ActivityEntry>>(['activity', projectId, 1], (old) =>
        old && !old.data.some((a) => a._id === entry._id) ? { ...old, data: [entry, ...old.data].slice(0, old.limit) } : old,
      );
    const onPresence = (payload: { projectId: string; users: Presence[] }) => {
      if (payload.projectId === projectId) setViewers(payload.users);
    };
    const refresh = (key: string) => () => queryClient.invalidateQueries({ queryKey: [key] });

    socket.on('task:created', onTask);
    socket.on('task:updated', onTask);
    socket.on('task:deleted', onDeleted);
    socket.on('comment:created', onComment);
    socket.on('activity:new', onActivity);
    socket.on('presence', onPresence);
    const onDocs = refresh('documents');
    const onMilestones = refresh('project');
    const onRequests = refresh('material-requests');
    const onAssignments = refresh('assignments');
    socket.on('document:created', onDocs);
    socket.on('milestone:updated', onMilestones);
    socket.on('material-request:updated', onRequests);
    socket.on('assignment:updated', onAssignments);

    return () => {
      socket.emit('project:leave', projectId);
      socket.off('connect', join);
      socket.off('task:created', onTask);
      socket.off('task:updated', onTask);
      socket.off('task:deleted', onDeleted);
      socket.off('comment:created', onComment);
      socket.off('activity:new', onActivity);
      socket.off('presence', onPresence);
      socket.off('document:created', onDocs);
      socket.off('milestone:updated', onMilestones);
      socket.off('material-request:updated', onRequests);
      socket.off('assignment:updated', onAssignments);
      setViewers([]);
    };
  }, [socket, projectId, queryClient, contractorId]);

  return { viewers };
}
