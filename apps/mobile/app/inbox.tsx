import { useEffect } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Card, Divider, EmptyState, ErrorBanner, ListRow, Pending, Screen, type IconName } from '@/components';
import { color, useTheme } from '@/theme';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/store';
import type { Waiting } from '@/lib/types';

/** The bell: what waits for this person, late things first. Opening it clears the red dot until something new comes. */
export default function Inbox() {
  useTheme();
  const { org } = useSession();
  const { data, error, refresh, refreshing } = useApi<{ items: Waiting[]; stamp: string }>('/v1/inbox');
  useEffect(() => {
    if (data && org) void AsyncStorage.setItem(`bell:${org.id}`, data.stamp);
  }, [data, org]);
  const now = data?.items.filter((i) => i.level === 'now') ?? [];
  const today = data?.items.filter((i) => i.level === 'today') ?? [];
  return (
    <Screen title="What needs you" onRefresh={refresh} refreshing={refreshing}>
      <ErrorBanner error={data ? error : null} onRetry={refresh} />
      {!data ? <Pending error={error} onRetry={refresh} shape={['list', 'list']} /> : !data.items.length ? (
        <EmptyState icon="bell-check-outline" title="All clear" body="Nothing is waiting for you right now." />
      ) : (
        [{ tag: 'Do these first', list: now }, { tag: 'Today', list: today }].map(({ tag, list }) => list.length ? (
          <Card key={tag} tag={tag}>
            {list.map((w, i) => (
              <View key={w.key}>
                {i ? <Divider /> : null}
                <ListRow testID={`inbox-${w.key}`} icon={w.icon as IconName} iconBg={w.level === 'now' ? color.warningSoft : undefined} iconColor={w.level === 'now' ? color.warning : undefined} title={w.title} onPress={() => router.push(w.path as never)} />
              </View>
            ))}
          </Card>
        ) : null)
      )}
    </Screen>
  );
}
