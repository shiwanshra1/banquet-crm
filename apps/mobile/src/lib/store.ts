import { useCallback, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api, ApiFail, currentOrg } from './api';

/**
 * Tiny data layer: memory cache + last copy on disk (so screens open offline), and `invalidate(prefix)`
 * to refetch every mounted screen that shows that data after a change. No extra library needed.
 */
const memory = new Map<string, unknown>();
const listeners = new Map<string, Set<() => void>>();
const keyOf = (path: string) => `${currentOrg() ?? '-'}|${path}`;

export function invalidate(...prefixes: string[]) {
  for (const [key, set] of listeners) {
    const path = key.slice(key.indexOf('|') + 1);
    if (prefixes.some((p) => path.startsWith(p))) set.forEach((fn) => fn());
  }
}

export function clearCache() {
  memory.clear();
  void AsyncStorage.getAllKeys().then((ks) => AsyncStorage.multiRemove(ks.filter((k) => k.startsWith('cache:'))));
}

export function useApi<T>(path: string | null) {
  const key = path ? keyOf(path) : null;
  const [data, setData] = useState<T | undefined>(() => (key ? (memory.get(key) as T | undefined) : undefined));
  const [error, setError] = useState<ApiFail | null>(null);
  const [loading, setLoading] = useState(!data && !!path);
  const [refreshing, setRefreshing] = useState(false);
  const alive = useRef(true);

  const load = useCallback(
    async (pull = false) => {
      if (!path || !key) return;
      if (pull) setRefreshing(true);
      try {
        const d = await api.get<T>(path);
        memory.set(key, d);
        void AsyncStorage.setItem(`cache:${key}`, JSON.stringify(d)).catch(() => undefined);
        if (alive.current) {
          setData(d);
          setError(null);
        }
      } catch (e) {
        if (!alive.current) return;
        setError(e instanceof ApiFail ? e : new ApiFail(0, 'error', 'Something went wrong.'));
        if (!memory.has(key)) {
          const saved = await AsyncStorage.getItem(`cache:${key}`).catch(() => null);
          if (saved && alive.current) setData(JSON.parse(saved) as T);
        }
      } finally {
        if (alive.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [path, key],
  );

  useEffect(() => {
    alive.current = true;
    if (!key) return;
    setData(memory.get(key) as T | undefined);
    setLoading(!memory.has(key));
    void load();
    const fn = () => void load();
    const set = listeners.get(key) ?? new Set();
    set.add(fn);
    listeners.set(key, set);
    return () => {
      alive.current = false;
      set.delete(fn);
    };
  }, [key, load]);

  return { data, error, loading, refreshing, refresh: () => load(true) };
}
