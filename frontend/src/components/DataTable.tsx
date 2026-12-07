import { useEffect, useState, type ReactNode } from 'react';
import { useDebounced } from '../lib/hooks';

export interface Column<T> {
  key: string;
  header: string;
  /** server-side sort field, if the column can be sorted */
  sort?: string;
  align?: 'right';
  render: (row: T) => ReactNode;
}

interface Props<T> {
  rows: T[];
  columns: Column<T>[];
  sort?: string;
  onSort?: (sort: string) => void;
  onRowClick?: (row: T) => void;
  rowClass?: (row: T) => string | undefined;
}

export function DataTable<T extends { _id: string }>({ rows, columns, sort, onSort, onRowClick, rowClass }: Props<T>) {
  const toggle = (field: string) => {
    if (!onSort) return;
    onSort(sort === field ? `-${field}` : field);
  };

  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            {columns.map((c) => {
              const active = sort?.replace(/^-/, '') === c.sort;
              const arrow = active ? (sort?.startsWith('-') ? ' ↓' : ' ↑') : '';
              return (
                <th key={c.key} className={c.align === 'right' ? 'num' : undefined}>
                  {c.sort && onSort ? (
                    <button className={`th-sort${active ? ' is-active' : ''}`} onClick={() => toggle(c.sort!)}>
                      {c.header}
                      {arrow}
                    </button>
                  ) : (
                    c.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row._id}
              className={[onRowClick ? 'is-clickable' : '', rowClass?.(row) ?? ''].join(' ').trim() || undefined}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
            >
              {columns.map((c) => (
                <td key={c.key} className={c.align === 'right' ? 'num' : undefined}>
                  {c.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Pagination({ page, totalPages, total, onPage }: { page: number; totalPages: number; total: number; onPage: (p: number) => void }) {
  if (total === 0) return null;
  return (
    <div className="pagination">
      <span className="muted">
        Page {page} of {totalPages} · {total} total
      </span>
      <div className="pagination__buttons">
        <button className="btn btn--ghost btn--sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          Previous
        </button>
        <button className="btn btn--ghost btn--sm" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>
          Next
        </button>
      </div>
    </div>
  );
}

/** Keeps its own text and only reports after the user pauses typing. */
export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  const [text, setText] = useState(value);
  const debounced = useDebounced(text, 300);

  useEffect(() => {
    if (debounced !== value) onChange(debounced);
  }, [debounced]);

  return (
    <input
      className="search"
      type="search"
      value={text}
      placeholder={placeholder}
      onChange={(e) => setText(e.target.value)}
      aria-label={placeholder}
    />
  );
}
