import type { ReactNode } from 'react';
import { initials, label } from '../lib/format';

/** Small presentational pieces shared across features. */

const TONES: Record<string, string> = {
  // project
  planning: 'slate',
  active: 'blue',
  on_hold: 'amber',
  completed: 'green',
  cancelled: 'slate',
  // tasks
  todo: 'slate',
  in_progress: 'blue',
  review: 'violet',
  done: 'green',
  // approvals, requests, invoices, milestones
  pending: 'amber',
  submitted: 'amber',
  waiting: 'slate',
  approved: 'green',
  fulfilled: 'green',
  paid: 'green',
  rejected: 'red',
  open: 'slate',
  inactive: 'slate',
  // priority
  low: 'slate',
  medium: 'blue',
  high: 'amber',
  critical: 'red',
};

export function Badge({ value, text }: { value: string; text?: string }) {
  return <span className={`badge badge--${TONES[value] ?? 'slate'}`}>{text ?? label(value)}</span>;
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {subtitle && <p className="muted">{subtitle}</p>}
      </div>
      {actions && <div className="page-head__actions">{actions}</div>}
    </div>
  );
}

export function Empty({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <p className="empty__title">{title}</p>
      {hint && <p className="muted">{hint}</p>}
      {action}
    </div>
  );
}

export function Progress({ value, tone }: { value: number; tone?: 'danger' | 'warn' }) {
  const width = Math.max(0, Math.min(100, value));
  return (
    <div className={`progress${tone ? ` progress--${tone}` : ''}`} title={`${value}%`}>
      <div className="progress__fill" style={{ width: `${width}%` }} />
    </div>
  );
}

export function Stat({ label: name, value, note, tone }: { label: string; value: ReactNode; note?: ReactNode; tone?: 'danger' | 'warn' | 'ok' }) {
  return (
    <div className={`stat${tone ? ` stat--${tone}` : ''}`}>
      <span className="stat__label">{name}</span>
      <span className="stat__value">{value}</span>
      {note && <span className="stat__note">{note}</span>}
    </div>
  );
}

export function Field({ label: name, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{name}</span>
      {children}
      {hint && <small className="muted">{hint}</small>}
    </label>
  );
}

export function Loading({ text = 'Loading…' }: { text?: string }) {
  return <div className="loading">{text}</div>;
}

export function ErrorNote({ message }: { message: string }) {
  return <div className="error-note">{message}</div>;
}

export function Avatar({ name, size = 'md' }: { name: string; size?: 'sm' | 'md' }) {
  const letters = initials(name);
  return (
    <span className={`avatar avatar--${size}`} title={name}>
      {letters}
    </span>
  );
}
