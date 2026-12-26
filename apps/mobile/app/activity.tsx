import { useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { AppText, BigButton, Card, EmptyState, ErrorBanner, Pending, Screen } from '@/components';
import { color, useTheme } from '@/theme';
import { api } from '@/lib/api';
import { useApi } from '@/lib/store';
import { hhmm } from '@/lib/labels3';
import { dateLabel, readable } from '@/lib/format';

interface Row { id: string; action: string; entity: string; at: string; summary: string; byName: string | null }

/** Everything that happened, newest first: who did what and when. */
export default function Activity() {
  useTheme();
  const { data, error, refresh, refreshing } = useApi<{ activity: Row[] }>('/v1/team/activity');
  const [more, setMore] = useState<Row[]>([]);
  const [loadingMore, setLoadingMore] = useState(false);
  const rows = [...(data?.activity ?? []), ...more];
  const loadMore = async () => {
    const last = rows[rows.length - 1];
    if (!last) return;
    setLoadingMore(true);
    try {
      const r = await api.get<{ activity: Row[] }>(`/v1/team/activity?before=${encodeURIComponent(last.at)}`);
      setMore((m) => [...m, ...r.activity]);
    } finally {
      setLoadingMore(false);
    }
  };
  const ist = (iso: string) => new Date(Date.parse(iso) + 330 * 60_000).toISOString().slice(0, 10);
  let lastDay = '';
  return (
    <Screen title="Activity" subtitle="Who did what" onRefresh={() => { setMore([]); refresh(); }} refreshing={refreshing}>
      <ErrorBanner error={data ? error : null} onRetry={refresh} />
      {!data ? <Pending error={error} onRetry={refresh} shape={['feed']} /> : !rows.length ? <EmptyState icon="timeline-text-outline" title="Nothing yet" /> : (
        <Card>
          {rows.map((r, i) => {
            const d = ist(r.at);
            const head = d !== lastDay;
            lastDay = d;
            return (
              <Animated.View key={r.id} entering={i < 20 ? FadeInDown.delay(i * 20).duration(250) : undefined}>
                {head ? <AppText variant="tag" weight="bold" tone="muted" caps className="mb-1 mt-2">{dateLabel(d as never)}</AppText> : null}
                <View className="flex-row gap-2 py-2">
                  <View className="items-center" style={{ width: 64 }}>
                    <AppText variant="caption" tone="muted" tabular numberOfLines={1}>{hhmm(r.at)}</AppText>
                  </View>
                  <View className="mt-2 h-2 w-2 rounded-chip" style={{ backgroundColor: color.primaryFill }} />
                  <View className="flex-1">
                    <AppText>{readable(r.summary)}</AppText>
                    {r.byName ? <AppText variant="caption" tone="muted">{r.byName}</AppText> : null}
                  </View>
                </View>
              </Animated.View>
            );
          })}
        </Card>
      )}
      {rows.length >= 60 ? <BigButton variant="soft" label="Show older" onPress={loadMore} loading={loadingMore} /> : null}
    </Screen>
  );
}
