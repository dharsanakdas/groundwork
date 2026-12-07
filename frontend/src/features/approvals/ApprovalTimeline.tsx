import { date, ROLE_NAMES, timeAgo } from '../../lib/format';
import type { Approval } from '../../types';

/** The chain of stages plus the full decision history, oldest first. */
export function ApprovalTimeline({ approval }: { approval: Approval }) {
  return (
    <div className="timeline">
      <ol className="stages">
        {approval.stages.map((stage, i) => (
          <li key={i} className={`stage stage--${stage.status}`}>
            <span className="stage__dot" aria-hidden />
            <div>
              <strong>{ROLE_NAMES[stage.role]}</strong>
              <div className="small muted">
                {stage.status === 'waiting' && 'Waiting for earlier step'}
                {stage.status === 'pending' && 'Needs a decision'}
                {(stage.status === 'approved' || stage.status === 'rejected') &&
                  `${stage.status === 'approved' ? 'Approved' : 'Rejected'} by ${stage.reviewerName ?? 'reviewer'} · ${date(stage.decidedAt)}`}
              </div>
              {stage.comment && <q className="stage__comment">{stage.comment}</q>}
            </div>
          </li>
        ))}
      </ol>
      <details className="history">
        <summary>History ({approval.history.length})</summary>
        <ul>
          {approval.history.map((h, i) => (
            <li key={i}>
              <span className="muted small">{timeAgo(h.at)}</span> <strong>{h.actorName}</strong> ({ROLE_NAMES[h.role] ?? h.role}) {h.action}
              {h.comment && <> — “{h.comment}”</>}
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
