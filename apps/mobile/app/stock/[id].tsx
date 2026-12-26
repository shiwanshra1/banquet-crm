import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { AppText, Badge, BigButton, Card, KeyValue, ListRow, Pending, Screen } from '@/components';
import { color } from '@/theme';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/store';
import { dateLabel, formatINR, qty } from '@/lib/format';
import type { MoveOut, StockRow } from '@/lib/types';

const moves = (): Record<string, { label: string; icon: 'truck-delivery-outline'; bg: string; fg: string }> => ({
  purchase: { label: 'Stock in', icon: 'truck-delivery-outline', bg: color.successSoft, fg: color.success },
  issue: { label: 'Issued', icon: 'silverware-fork-knife' as 'truck-delivery-outline', bg: color.primarySoft, fg: color.primary },
  wastage: { label: 'Wasted', icon: 'delete-variant' as 'truck-delivery-outline', bg: color.dangerSoft, fg: color.danger },
  return: { label: 'Returned', icon: 'keyboard-return' as 'truck-delivery-outline', bg: color.surfaceMuted, fg: color.primary },
  moved: { label: 'Moved', icon: 'swap-horizontal' as 'truck-delivery-outline', bg: color.primarySoft, fg: color.primary },
  adjust: { label: 'Count fix', icon: 'clipboard-check-outline' as 'truck-delivery-outline', bg: color.warningSoft, fg: color.warning },
});

/** The server notes which order or purchase a move belongs to by its code. People need the word, not the code. */
const plainNote = (note: string) => note.replace(/^Order or_\w+$/, 'Cafe order').replace(/^PO po_\w+$/, 'Purchase order');

export default function ItemScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { can } = useSession();
  const { data, refresh, error } = useApi<{ item: { id: string; name: string; unit: string }; moves: MoveOut[] }>(`/v1/inventory/items/${id}/moves`);
  const { data: list } = useApi<{ items: StockRow[] }>('/v1/inventory/items?days=7');
  const row = list?.items.find((i) => i.itemId === id);
  if (!data) return <Screen title="Item"><Pending error={error} onRetry={refresh} shape={['detail', 'buttons', 'list']} /></Screen>;
  const unit = data.item.unit;
  return (
    <Screen title={data.item.name} subtitle={row?.category} onRefresh={refresh}>
      {row ? (
        <Card quiet={row.status === 'ok'}>
          <View className="flex-row items-center">
            <View className="flex-1">
              <AppText variant="tag" tone="muted" caps>On hand</AppText>
              <AppText variant="display" weight="bold">{qty(row.onHand, unit)}</AppText>
            </View>
            <Badge tone={row.status === 'short' ? 'danger' : row.status === 'low' ? 'peach' : 'green'} label={row.status === 'short' ? 'Short' : row.status === 'low' ? 'Low' : 'OK'} />
          </View>
          <KeyValue k="Needed for events (7 days)" v={qty(row.reserved, unit)} />
          <KeyValue k="Usual use per day" v={qty(row.avgDailyUse, unit)} />
          <KeyValue k="Lasts about" v={row.daysOfCover === null ? '—' : `${row.daysOfCover} days`} />
          <KeyValue k="Reorder below" v={qty(row.reorderLevel, unit)} />
          <KeyValue k={`Cost per ${unit}`} v={formatINR(row.costPaise)} />
          {row.suggestQty > 0 ? <KeyValue k="Suggested to buy" v={qty(row.suggestQty, unit)} bold /> : null}
        </Card>
      ) : null}
      {can('inventory.manage') ? (
        <View className="flex-row gap-2">
          <View className="flex-1"><BigButton compact icon="truck-delivery-outline" label="Stock in" onPress={() => router.push(`/stock/move?type=purchase&itemId=${id}`)} /></View>
          <View className="flex-1"><BigButton compact variant="soft" icon="silverware-fork-knife" label="Issue" onPress={() => router.push(`/stock/move?type=issue&itemId=${id}`)} /></View>
          <View className="flex-1"><BigButton compact variant="soft" icon="delete-variant" label="Waste" onPress={() => router.push(`/stock/move?type=wastage&itemId=${id}`)} /></View>
        </View>
      ) : null}
      <Card title="History">
        {data.moves.length ? null : <AppText tone="muted">No movements yet.</AppText>}
        {data.moves.map((m) => {
          // Stock sent from one store to another is saved as a pair of fixes, noted "Main store → Cafe".
          const k = moves()[m.type === 'adjust' && m.note.includes(' → ') ? 'moved' : m.type] ?? moves().adjust!;
          return (
            <ListRow key={m.id} icon={k.icon} iconBg={k.bg} iconColor={k.fg} title={`${k.label} ${m.qty > 0 ? '+' : ''}${qty(m.qty, unit)}`} subtitle={[dateLabel(m.createdAt.slice(0, 10) as never), m.reason, m.expiresOn ? `expires ${dateLabel(m.expiresOn as never)}` : '', plainNote(m.note)].filter(Boolean).join(' · ')} />
          );
        })}
      </Card>
    </Screen>
  );
}
