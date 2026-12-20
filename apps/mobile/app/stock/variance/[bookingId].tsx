import { View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { AppText, Card, EmptyState, Loading, Screen } from '@/components';
import { pastel } from '@/theme';
import { useApi } from '@/lib/store';
import { formatINR, qty } from '@/lib/format';

interface Row { itemId: string; name: string; unit: string; expected: number; actual: number; diff: number; diffPct: number | null; diffValuePaise: number }

/** Recipe says X, kitchen took Y: shows over-issue (possible leakage) per item for one event. */
export default function Variance() {
  const { bookingId } = useLocalSearchParams<{ bookingId: string }>();
  const { data } = useApi<{ booking: { title: string; plates: number }; rows: Row[]; leakagePaise: number }>(`/v1/inventory/events/${bookingId}/variance`);
  if (!data) return <Screen title="Used vs plan"><Loading /></Screen>;
  return (
    <Screen title="Used vs plan" subtitle={`${data.booking.title} · ${data.booking.plates} plates`}>
      <Card green={data.leakagePaise === 0} style={data.leakagePaise ? { backgroundColor: pastel.peach } : undefined}>
        <AppText variant="tag" tone="muted" caps>Extra taken beyond recipe</AppText>
        <AppText variant="display" weight="bold">{formatINR(data.leakagePaise)}</AppText>
        <AppText variant="caption" tone="muted">Issue stock against this event (Stock → Issue → pick the event) to fill this in.</AppText>
      </Card>
      {data.rows.length ? (
        <Card title="Per item">
          {data.rows.map((r) => (
            <View key={r.itemId} className="flex-row items-center gap-2 border-b border-border py-2">
              <View className="flex-1">
                <AppText weight="medium">{r.name}</AppText>
                <AppText variant="caption" tone="muted">Plan {qty(r.expected, r.unit)} · used {qty(r.actual, r.unit)}</AppText>
              </View>
              <AppText weight="bold" tone={r.diff > 0 ? 'danger' : r.diff < 0 ? 'success' : 'muted'}>
                {r.diff > 0 ? '+' : ''}{qty(r.diff, r.unit)}{r.diffPct !== null ? ` (${r.diffPct}%)` : ''}
              </AppText>
            </View>
          ))}
        </Card>
      ) : (
        <EmptyState icon="scale-balance" title="Nothing to compare yet" body="Give the booking a menu, then issue stock against it." />
      )}
    </Screen>
  );
}
