import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { errorMessage, errorStatus } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { useToast } from '../../components/Toasts';
import { Badge } from '../../components/ui';
import { money, refId, refName, ROLE_NAMES, timeAgo } from '../../lib/format';
import type { Approval } from '../../types';
import { approvalsApi, TYPE_LABEL } from './api';
import { ApprovalTimeline } from './ApprovalTimeline';

export function ApprovalCard({ approval, highlight }: { approval: Approval; highlight?: boolean }) {
  const { user } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [comment, setComment] = useState('');
  const [expanded, setExpanded] = useState(!!highlight);

  const stage = approval.stages[approval.currentStage];
  const mine = refId(approval.requestedBy) === user?.id;
  // UI hint only: the server makes the real decision about who may act
  const canAct = approval.status === 'pending' && stage?.role === user?.role && !mine;

  const decide = useMutation({
    mutationFn: (action: 'approve' | 'reject') =>
      action === 'approve' ? approvalsApi.approve(approval._id, comment || undefined) : approvalsApi.reject(approval._id, comment),
    onSuccess: (updated, action) => {
      toast.success(
        action === 'reject' ? 'Rejected' : updated.status === 'approved' ? 'Approved' : 'Approved, sent to next reviewer',
        approval.title,
      );
      setComment('');
      queryClient.invalidateQueries({ queryKey: ['approvals'] });
      queryClient.invalidateQueries({ queryKey: ['material-requests'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err) => {
      toast.error(errorStatus(err) === 409 ? 'Already handled' : "Couldn't record the decision", errorMessage(err));
      queryClient.invalidateQueries({ queryKey: ['approvals'] });
    },
  });

  return (
    <article className={`approval${highlight ? ' is-highlight' : ''}`}>
      <header className="approval__head" onClick={() => setExpanded((e) => !e)}>
        <div>
          <span className="eyebrow">{TYPE_LABEL[approval.type]}</span>
          <h3>{approval.title}</h3>
          <p className="muted small">
            {refName(approval.projectId)} · requested by {refName(approval.requestedBy)} · {timeAgo(approval.createdAt)}
          </p>
        </div>
        <div className="approval__side">
          {approval.amount > 0 && <strong>{money(approval.amount)}</strong>}
          <Badge value={approval.status} />
          {approval.status === 'pending' && stage && (
            <small className="muted">
              step {approval.currentStage + 1} of {approval.stages.length}: {ROLE_NAMES[stage.role]}
            </small>
          )}
        </div>
      </header>

      {expanded && <ApprovalTimeline approval={approval} />}

      {canAct && (
        <div className="approval__actions">
          <input
            placeholder="Comment (required to reject)"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            maxLength={1000}
          />
          <button className="btn btn--primary btn--sm" onClick={() => decide.mutate('approve')} disabled={decide.isPending}>
            Approve
          </button>
          <button
            className="btn btn--danger btn--sm"
            onClick={() => decide.mutate('reject')}
            disabled={decide.isPending || !comment.trim()}
            title={!comment.trim() ? 'Add a comment to reject' : undefined}
          >
            Reject
          </button>
        </div>
      )}
      {approval.status === 'pending' && mine && <p className="muted small approval__note">You submitted this; someone else has to review it.</p>}
    </article>
  );
}
