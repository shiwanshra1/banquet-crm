import { useEffect, useState } from 'react';
import { router } from 'expo-router';
import { AppText, Card, EmptyState, ErrorBanner, ListRow, Pending, Screen, SearchBox } from '@/components';
import { useTheme } from '@/theme';
import { TYPE_LABEL } from '@/lib/admin';
import { many } from '@/lib/format';
import { ago } from '@/lib/labels3';
import { useApi } from '@/lib/store';

interface Row { id: string; name: string; city: string; type: string; owner?: string; logins: number; staff: number; lastAt?: string }

/** Every property on AtithiFlow, newest first. */
export default function Properties() {
  useTheme();
  const [q, setQ] = useState('');
  const [sent, setSent] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setSent(q.trim()), 350);
    return () => clearTimeout(t);
  }, [q]);
  const { data, error, refresh, refreshing } = useApi<{ properties: Row[] }>(`/v1/admin/properties?q=${encodeURIComponent(sent)}`);
  return (
    <Screen title="Properties" onRefresh={refresh} refreshing={refreshing}>
      <SearchBox value={q} onChange={setQ} placeholder="Property, city or owner" />
      <ErrorBanner error={data ? error : null} onRetry={refresh} />
      {!data ? <Pending error={error} onRetry={refresh} shape={['list']} /> : !data.properties.length ? <EmptyState icon="magnify" title="Nothing found" /> : (
        <Card>
          {data.properties.map((p) => (
            <ListRow key={p.id} icon={p.type === 'airbnb' ? 'home-heart' : 'office-building-outline'} title={p.name} subtitle={`${TYPE_LABEL[p.type] ?? p.type} · ${p.city}${p.owner ? ` · ${p.owner}` : ''} · ${many(p.logins, 'login')}`} right={<AppText variant="caption" tone="muted">{p.lastAt ? ago(p.lastAt) : 'Never used'}</AppText>} onPress={() => router.push(`/admin/property/${p.id}`)} />
          ))}
        </Card>
      )}
    </Screen>
  );
}
