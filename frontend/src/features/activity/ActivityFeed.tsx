import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { cleanParams, http } from '../../api/client';
import { Pagination } from '../../components/DataTable';
import { Avatar, Empty, Loading } from '../../components/ui';
import { ROLE_NAMES, timeAgo } from '../../lib/format';
import type { ActivityEntry, Page } from '../../types';

/** Audit trail for a project: who did what, and when. New entries arrive over the socket. */
export function ActivityFeed({ projectId }: { projectId: string }) {
  const [page, setPage] = useState(1);
  const { data, isLoading } = useQuery({
    queryKey: ['activity', projectId, page],
    queryFn: async () =>
      (await http.get<Page<ActivityEntry>>('/activity', { params: cleanParams({ projectId, page, limit: 25 }) })).data,
    placeholderData: keepPreviousData,
  });

  if (isLoading) return <Loading />;
  if (!data || data.data.length === 0) return <Empty title="No activity yet" />;

  return (
    <section className="card">
      <ul className="feed">
        {data.data.map((a) => (
          <li key={a._id} className="feed__item">
            <Avatar name={a.actorName} size="sm" />
            <div>
              <p>
                <strong>{a.actorName}</strong> {a.summary}
              </p>
              <small className="muted">
                {a.actorRole ? `${ROLE_NAMES[a.actorRole]} · ` : ''}
                <time dateTime={a.createdAt} title={new Date(a.createdAt).toLocaleString('en-IN')}>
                  {timeAgo(a.createdAt)}
                </time>{' '}
                · <code>{a.action}</code>
              </small>
            </div>
          </li>
        ))}
      </ul>
      <Pagination page={data.page} totalPages={data.totalPages} total={data.total} onPage={setPage} />
    </section>
  );
}
