import { useState } from 'react';
import { Badge } from '../../components/ui';
import type { Task } from '../../types';

interface Props {
  tasks: Task[];
  value: string[];
  onChange: (ids: string[]) => void;
  excludeId?: string;
}

/** Pick prerequisite tasks. Cycles are rejected by the API; this just keeps the list tidy. */
export function DependencyPicker({ tasks, value, onChange, excludeId }: Props) {
  const [query, setQuery] = useState('');
  const selected = tasks.filter((t) => value.includes(t._id));
  const options = tasks
    .filter((t) => t._id !== excludeId && !value.includes(t._id))
    .filter((t) => !query || t.title.toLowerCase().includes(query.toLowerCase()))
    .slice(0, 6);

  return (
    <div className="deps">
      <span className="field-label">Depends on</span>
      <div className="deps__selected">
        {selected.length === 0 && <span className="muted small">No prerequisites</span>}
        {selected.map((t) => (
          <span key={t._id} className="deps__chip">
            {t.title} <Badge value={t.status} />
            <button type="button" className="icon-btn icon-btn--sm" onClick={() => onChange(value.filter((id) => id !== t._id))} aria-label={`Remove ${t.title}`}>
              ×
            </button>
          </span>
        ))}
      </div>
      <input type="search" placeholder="Search tasks to add…" value={query} onChange={(e) => setQuery(e.target.value)} />
      {query && (
        <ul className="deps__options">
          {options.length === 0 && <li className="muted small">No matches</li>}
          {options.map((t) => (
            <li key={t._id}>
              <button
                type="button"
                onClick={() => {
                  onChange([...value, t._id]);
                  setQuery('');
                }}
              >
                {t.title}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
