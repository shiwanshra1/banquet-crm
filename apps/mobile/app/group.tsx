import { View } from 'react-native';
import { router } from 'expo-router';
import { ROLE_LABEL, type Role } from '@atithi/shared';
import { AppText, Bar, Card, EmptyState, Pending, Screen, StatTile } from '@/components';
import { color, useTheme } from '@/theme';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/store';
import { formatINRShort, many } from '@/lib/format';

interface Group { properties: { id: string; name: string; city: string; role: Role; todayPaise: number; mtdPaise: number; occupancyPct: number | null }[]; totals: { todayPaise: number; mtdPaise: number } }

/** Every property you own or manage, side by side. Tap one to switch to it. */
export default function GroupView() {
  useTheme();
  const { switchOrg } = useSession();
  const { data, refresh, refreshing, error } = useApi<Group>('/v1/group');
  if (!data) return <Screen title="All properties"><Pending error={error} onRetry={refresh} shape={['stats', 'bars', 'bars']} /></Screen>;
  const max = Math.max(1, ...data.properties.map((p) => p.mtdPaise));
  return (
    <Screen title="All properties" subtitle={many(data.properties.length, 'property', 'properties')} onRefresh={refresh} refreshing={refreshing}>
      <View className="flex-row gap-2">
        <StatTile icon="cash" tone="green" label="Today, all" value={formatINRShort(data.totals.todayPaise)} />
        <StatTile icon="calendar-month-outline" label="This month, all" value={formatINRShort(data.totals.mtdPaise)} />
      </View>
      {!data.properties.length ? <EmptyState icon="domain" title="No properties" /> : data.properties.map((p) => (
        <Card key={p.id} tag={`${p.city} · ${ROLE_LABEL[p.role]}`} title={p.name} onPress={() => { switchOrg(p.id); router.replace('/command'); }}>
          <View className="gap-2">
            <Bar label="This month" value={p.mtdPaise} max={max} right={formatINRShort(p.mtdPaise)} tint={color.action} />
            <AppText variant="caption" tone="muted">Today {formatINRShort(p.todayPaise)}{p.occupancyPct !== null ? ` · ${p.occupancyPct}% rooms occupied` : ''}</AppText>
          </View>
        </Card>
      ))}
    </Screen>
  );
}
