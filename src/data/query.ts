import { useEffect, useState, useSyncExternalStore } from 'react';

/** Minimal query cache: components read with useQuery, mutations call invalidate(). */
const cache = new Map<string, { data?: unknown; promise?: Promise<unknown> }>();
const listeners = new Set<() => void>();
let version = 0;

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function invalidate(...prefixes: string[]): void {
  for (const k of [...cache.keys()]) if (!prefixes.length || prefixes.some((p) => k.startsWith(p))) cache.delete(k);
  version++;
  listeners.forEach((l) => l());
}

export function useQuery<T>(key: string | null, fn: () => Promise<T>): { data: T | undefined; error: unknown } {
  const v = useSyncExternalStore(subscribe, () => version);
  const [state, setState] = useState<{ key: string; data?: T; error?: unknown }>();

  useEffect(() => {
    if (!key) return;
    let alive = true;
    const entry = cache.get(key);
    if (entry && 'data' in entry) {
      setState({ key, data: entry.data as T });
      return;
    }
    const p = (entry?.promise as Promise<T> | undefined) ?? fn();
    cache.set(key, { promise: p });
    p.then(
      (data) => {
        cache.set(key, { data });
        if (alive) setState({ key, data });
      },
      (error) => {
        cache.delete(key);
        if (alive) setState((s) => ({ key, data: s?.key === key ? s.data : undefined, error }));
      },
    );
    return () => {
      alive = false;
    };
    // fn is intentionally not a dependency: the key identifies the query.
  }, [key, v]);

  if (!key) return { data: undefined, error: undefined };
  const entry = cache.get(key);
  // Keep showing the previous value while a refetch is in flight.
  const data = entry && 'data' in entry ? (entry.data as T) : state?.key === key ? state.data : undefined;
  return { data, error: state?.key === key ? state.error : undefined };
}
