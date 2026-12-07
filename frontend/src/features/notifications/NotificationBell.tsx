import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { http } from '../../api/client';
import { timeAgo } from '../../lib/format';
import type { Notification } from '../../types';

interface Feed {
  data: Notification[];
  unreadCount: number;
}

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data } = useQuery({
    queryKey: ['notifications'],
    queryFn: async () => (await http.get<Feed>('/notifications', { params: { limit: 15 } })).data,
    refetchInterval: 60_000, // safety net in case the socket is down
  });

  const markRead = useMutation({
    mutationFn: (id: string) => http.post(`/notifications/${id}/read`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });
  const markAll = useMutation({
    mutationFn: () => http.post('/notifications/read-all'),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const unread = data?.unreadCount ?? 0;

  return (
    <div className="bell" ref={ref}>
      <button className="icon-btn bell__button" onClick={() => setOpen((o) => !o)} aria-label={`Notifications, ${unread} unread`}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {unread > 0 && <span className="bell__count">{unread > 9 ? '9+' : unread}</span>}
      </button>

      {open && (
        <div className="bell__panel">
          <div className="bell__head">
            <strong>Notifications</strong>
            {unread > 0 && (
              <button className="link" onClick={() => markAll.mutate()}>
                Mark all read
              </button>
            )}
          </div>
          {!data?.data.length && <p className="muted bell__empty">Nothing yet.</p>}
          <ul className="bell__list">
            {data?.data.map((n) => (
              <li key={n._id}>
                <button
                  className={`bell__item${n.readAt ? '' : ' is-unread'}`}
                  onClick={() => {
                    if (!n.readAt) markRead.mutate(n._id);
                    setOpen(false);
                    if (n.link) navigate(n.link);
                  }}
                >
                  <span className="bell__title">{n.title}</span>
                  <span className="bell__body">{n.body}</span>
                  <span className="bell__time">{timeAgo(n.createdAt)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
