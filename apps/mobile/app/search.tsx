import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppText, Card, Divider, EmptyState, ErrorBanner, ListRow, Screen, SearchBox, Skeleton, type IconName } from '@/components';
import { pagesFor } from '@/lib/pages';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/store';
import { hindi } from '@atithi/i18n';

interface Hit { kind: string; icon: string; title: string; sub: string; path: string }

/** Find anything: guests, leads, events, items, staff, dishes, and every page of the app (in English or Hindi). */
export default function Search() {
  const { me, org, can } = useSession();
  const [q, setQ] = useState('');
  const [sent, setSent] = useState('');
  const [recent, setRecent] = useState<string[]>([]);
  const rk = `recent:${org?.id}`;
  useEffect(() => {
    void AsyncStorage.getItem(rk).then((v) => v && setRecent(JSON.parse(v) as string[]));
  }, [rk]);
  // Wait until typing pauses, so slow internet is asked once and not once per letter.
  useEffect(() => {
    const t = setTimeout(() => setSent(q.trim().length >= 2 ? q.trim() : ''), 350);
    return () => clearTimeout(t);
  }, [q]);
  const { data, error, refresh } = useApi<{ q: string; hits: Hit[] }>(sent ? `/v1/search?q=${encodeURIComponent(sent)}` : null);
  const pages = useMemo(() => {
    const mine = pagesFor({ can, venueType: org?.venueType, properties: me?.orgs.length ?? 1 });
    const w = q.trim().toLowerCase();
    return w ? mine.filter((p) => `${p.title} ${p.words ?? ''} ${hindi(p.title) ?? ''}`.toLowerCase().includes(w)).slice(0, 6) : [];
  }, [q, can, org?.venueType, me?.orgs.length]);
  const open = (path: string) => {
    const word = q.trim();
    if (word) {
      const next = [word, ...recent.filter((r) => r !== word)].slice(0, 6);
      setRecent(next);
      void AsyncStorage.setItem(rk, JSON.stringify(next));
    }
    router.push(path as never);
  };
  const hits = sent ? data?.hits : undefined;
  const waiting = !!q.trim() && q.trim().length >= 2 && !hits && !error;
  return (
    <Screen title="Search">
      <SearchBox value={q} onChange={setQ} placeholder="Guest, mobile, item, page…" autoFocus testID="search-box" />
      <ErrorBanner error={error} onRetry={refresh} />
      {!q.trim() && recent.length ? (
        <Card tag="Recent">
          {recent.map((r, i) => <View key={r}>{i ? <Divider /> : null}<ListRow icon="history" title={r} onPress={() => setQ(r)} /></View>)}
        </Card>
      ) : null}
      {pages.length ? (
        <Card tag="Pages">
          {pages.map((p, i) => <View key={p.path}>{i ? <Divider /> : null}<ListRow icon={p.icon} title={p.title} onPress={() => open(p.path)} testID={`page-${p.path.slice(1).replace('/', '-')}`} /></View>)}
        </Card>
      ) : null}
      {waiting ? <Skeleton shape={['list']} /> : null}
      {hits?.length ? (
        <Card tag="Found">
          {hits.map((h, i) => <View key={`${h.kind}${h.path}${i}`}>{i ? <Divider /> : null}<ListRow icon={h.icon as IconName} title={h.title} subtitle={h.sub} right={<AppText variant="caption" tone="muted">{h.kind}</AppText>} onPress={() => open(h.path)} /></View>)}
        </Card>
      ) : null}
      {hits && !hits.length && !pages.length ? <EmptyState icon="magnify" title="Nothing found" body="Try a shorter word or the last digits of the mobile number." /> : null}
    </Screen>
  );
}
