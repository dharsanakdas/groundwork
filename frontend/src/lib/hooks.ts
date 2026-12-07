import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

export function useDebounced<T>(value: T, delay = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);
  return debounced;
}

/**
 * List filters live in the URL (?q=&status=&page=2) so a filtered view can be shared or
 * bookmarked, and the back button works. Changing any filter resets to page 1.
 */
export function useListParams<K extends string>(keys: readonly K[], defaults: Partial<Record<K | 'page' | 'sort', string>> = {}) {
  const [params, setParams] = useSearchParams();

  const values = useMemo(() => {
    const out = {} as Record<K | 'page' | 'sort', string>;
    for (const key of [...keys, 'page', 'sort'] as (K | 'page' | 'sort')[]) {
      out[key] = params.get(key) ?? defaults[key] ?? '';
    }
    return out;
  }, [params]);

  const set = (patch: Partial<Record<K | 'page' | 'sort', string>>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(patch) as [string, string | undefined][]) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    if (!('page' in patch)) next.delete('page');
    setParams(next, { replace: true });
  };

  return { values, set, page: Number(values.page || 1) };
}
