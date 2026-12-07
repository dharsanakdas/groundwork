import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { errorMessage } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { useToast } from '../../components/Toasts';
import { Avatar } from '../../components/ui';
import { refName, timeAgo } from '../../lib/format';
import type { Comment } from '../../types';
import { tasksApi } from './api';

export function CommentThread({ taskId }: { taskId: string }) {
  const { user, can } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const key = ['comments', taskId];
  const [body, setBody] = useState('');

  const { data } = useQuery({ queryKey: key, queryFn: () => tasksApi.comments(taskId) });

  const post = useMutation({
    mutationFn: (text: string) => tasksApi.comment(taskId, text),
    // show the comment right away, greyed out until the server confirms
    onMutate: async (text) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<{ data: Comment[] }>(key);
      const placeholder: Comment = {
        _id: `pending-${Date.now()}`,
        taskId,
        body: text,
        createdAt: new Date().toISOString(),
        authorId: { _id: user!.id, name: user!.name, role: user!.role },
        pending: true,
      };
      queryClient.setQueryData<{ data: Comment[] }>(key, (old) => ({ data: [...(old?.data ?? []), placeholder] }));
      return { previous, placeholderId: placeholder._id };
    },
    onSuccess: (saved, _text, ctx) => {
      queryClient.setQueryData<{ data: Comment[] }>(key, (old) => {
        const list = (old?.data ?? []).filter((c) => c._id !== ctx?.placeholderId && c._id !== saved._id);
        return { data: [...list, saved] };
      });
    },
    onError: (err, text, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(key, ctx.previous);
      setBody(text);
      toast.error('Comment not posted', errorMessage(err));
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const text = body.trim();
    if (!text) return;
    setBody('');
    post.mutate(text);
  };

  return (
    <div className="comments">
      <h4>Discussion</h4>
      {data?.data.length === 0 && <p className="muted small">No comments yet.</p>}
      <ul>
        {data?.data.map((c) => (
          <li key={c._id} className={`comment${c.pending ? ' is-pending' : ''}`}>
            <Avatar name={refName(c.authorId)} size="sm" />
            <div>
              <div className="comment__meta">
                <strong>{refName(c.authorId)}</strong>
                <span className="muted small">{c.pending ? 'sending…' : timeAgo(c.createdAt)}</span>
              </div>
              <p>{c.body}</p>
            </div>
          </li>
        ))}
      </ul>
      {can('task:comment') && (
        <form onSubmit={submit} className="comments__form">
          <textarea rows={2} placeholder="Write an update or question…" value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} />
          <button className="btn btn--sm btn--primary" disabled={!body.trim()}>
            Post
          </button>
        </form>
      )}
    </div>
  );
}
