import { View } from 'react-native';
import { AppText, Badge, Bar, Card, EmptyState, Pending, Screen } from '@/components';
import { color, useTheme } from '@/theme';
import { useApi } from '@/lib/store';
import { dateLabel, formatINR, formatINRShort, qty } from '@/lib/format';
import type { MoverRow } from '@/lib/types';

const V = { fast: { tone: 'green', label: 'Fast' }, steady: { tone: 'blue', label: 'Steady' }, slow: { tone: 'peach', label: 'Slow' }, dead: { tone: 'grey', label: 'Not used' } } as const;

/** Where the money goes: items ranked by value used (ABC), and batches about to expire. */
export default function Movers() {
  useTheme();
  const { data, error, refresh } = useApi<{ windowDays: number; movers: MoverRow[] }>('/v1/inventory/movers');
  const { data: ex } = useApi<{ batches: { itemId: string; name: string; unit: string; qty: number; expiresOn: string; daysLeft: number }[] }>('/v1/inventory/expiring');
  if (!data) return <Screen title="Fast & slow items"><Pending error={error} onRetry={refresh} shape={['chart', 'list']} /></Screen>;
  const max = Math.max(1, ...data.movers.map((m) => m.usedValuePaise));
  const dead = data.movers.filter((m) => m.velocity === 'dead' && m.onHand > 0);
  return (
    <Screen title="Fast & slow items" subtitle={`Last ${data.windowDays} days`}>
      {ex?.batches.length ? (
        <Card tag="Use first" title="Expiring soon" style={{ backgroundColor: color.warningSoft }}>
          {ex.batches.map((b, i) => (
            <View key={`${b.itemId}${i}`} className="flex-row items-center py-1">
              <AppText className="flex-1" weight="medium">{b.name} · {qty(b.qty, b.unit)}</AppText>
              <AppText variant="caption" tone={b.daysLeft <= 1 ? 'danger' : 'warning'} weight="bold">{b.daysLeft < 0 ? 'expired' : `${dateLabel(b.expiresOn as never)}`}</AppText>
            </View>
          ))}
        </Card>
      ) : null}
      {data.movers.length ? (
        <Card title="Value used">
          <View className="gap-4">
            {data.movers.filter((m) => m.velocity !== 'dead').map((m) => (
              <View key={m.itemId} className="gap-1">
                <Bar label={m.name} value={m.usedValuePaise} max={max} right={`${qty(m.usedQty, m.unit)} · ${formatINRShort(m.usedValuePaise)}`} tint={m.velocity === 'fast' ? color.successFill : m.velocity === 'steady' ? color.action : color.warning} />
                <Badge tone={V[m.velocity].tone} label={V[m.velocity].label} />
              </View>
            ))}
          </View>
        </Card>
      ) : (
        <EmptyState icon="chart-bar" title="No usage yet" body="Issue stock to the kitchen and this fills up." />
      )}
      {dead.length ? (
        <Card title="Sitting idle" tag="Money stuck on the shelf">
          {dead.map((m) => (
            <View key={m.itemId} className="flex-row py-1">
              <AppText className="flex-1">{m.name} · {qty(m.onHand, m.unit)}</AppText>
              <AppText tone="muted">{formatINR(Math.round(m.onHand * m.costPaise))}</AppText>
            </View>
          ))}
        </Card>
      ) : null}
    </Screen>
  );
}
