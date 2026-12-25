import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api, ApiFail, currentOrg } from './api';

/**
 * Tiny data layer: memory cache + last copy on disk (so screens open offline), and `invalidate(prefix)`
 * to refetch every mounted screen that shows that data after a change. No extra library needed.
 */
const memory = new Map<string, unknown>();
const listeners = new Map<string, Set<() => void>>();
/** When each copy was fetched; coming back to the app refreshes anything older than a minute. */
const fetchedAt = new Map<string, number>();
const STALE_MS = 60_000;
const keyOf = (path: string) => `${currentOrg() ?? '-'}|${path}`;

export function invalidate(...prefixes: string[]) {
  for (const [key, set] of listeners) {
    const path = key.slice(key.indexOf('|') + 1);
    if (prefixes.some((p) => path.startsWith(p))) set.forEach((fn) => fn());
  }
}

export function clearCache() {
  memory.clear();
  fetchedAt.clear();
  void AsyncStorage.getAllKeys().then((ks) => AsyncStorage.multiRemove(ks.filter((k) => k.startsWith('cache:'))));
}

AppState.addEventListener('change', (state) => {
  if (state !== 'active') return;
  for (const [key, set] of listeners) if (Date.now() - (fetchedAt.get(key) ?? 0) > STALE_MS) set.forEach((fn) => fn());
});

/**
 * Loads one address of the API. The copy saved on the phone is shown first, then replaced by the fresh one,
 * so a page opens at once even on slow internet, and still opens with none.
 */
export function useApi<T>(path: string | null) {
  const key = path ? keyOf(path) : null;
  // `key` travels with the data, so a page never shows the last property's or last filter's rows under a new heading.
  const [state, setState] = useState<{ key: string | null; data?: T }>(() => ({ key, data: key ? (memory.get(key) as T | undefined) : undefined }));
  const [error, setError] = useState<ApiFail | null>(null);
  const [loading, setLoading] = useState(!!key && !memory.has(key));
  const [refreshing, setRefreshing] = useState(false);
  const live = useRef<string | null>(null);

  const load = useCallback(
    async (pull = false) => {
      if (!path || !key) return;
      if (pull) setRefreshing(true);
      try {
        const d = await api.get<T>(path);
        memory.set(key, d);
        fetchedAt.set(key, Date.now());
        void AsyncStorage.setItem(`cache:${key}`, JSON.stringify(d)).catch(() => undefined);
        if (live.current === key) {
          setState({ key, data: d });
          setError(null);
        }
      } catch (e) {
        if (live.current === key) setError(e instanceof ApiFail ? e : new ApiFail(0, 'error', 'Something went wrong.'));
      } finally {
        if (live.current === key) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [path, key],
  );

  useEffect(() => {
    live.current = key;
    setError(null);
    if (!key) {
      setState({ key: null });
      setLoading(false);
      return;
    }
    if (memory.has(key)) setState({ key, data: memory.get(key) as T });
    else {
      setLoading(true);
      void AsyncStorage.getItem(`cache:${key}`)
        .then((saved) => {
          if (saved && live.current === key && !memory.has(key)) setState({ key, data: JSON.parse(saved) as T });
        })
        .catch(() => undefined);
    }
    void load();
    const fn = () => void load();
    const set = listeners.get(key) ?? new Set();
    set.add(fn);
    listeners.set(key, set);
    return () => {
      live.current = null;
      set.delete(fn);
      if (!set.size) listeners.delete(key);
    };
  }, [key, load]);

  return { data: state.key === key ? state.data : undefined, error, loading, refreshing, refresh: () => void load(true) };
}
