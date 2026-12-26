import { useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText, Badge, Card, EmptyState, ErrorBanner, IconTile, Pending, Segmented, TextField } from '@/components';
import { color, useTheme } from '@/theme';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/store';
import { qty } from '@/lib/format';
import type { StockRow } from '@/lib/types';

const FILTERS = [
  { value: 'buy', label: 'To buy' },
  { value: 'all', label: 'All items' },
] as const;

function Row({ r }: { r: StockRow }) {
  const badge = r.status === 'short' ? <Badge tone="danger" icon="alert" label="Short for events" /> : r.status === 'low' ? <Badge tone="peach" icon="arrow-down" label="Low" /> : <Badge tone="green" icon="check" label="OK" />;
  return (
    <Card onPress={() => router.push(`/stock/${r.itemId}`)}>
      <View className="flex-row items-start gap-2">
        <View className="flex-1 gap-1">
          <AppText variant="tag" tone="muted" caps>
            {r.category ?? 'item'}
          </AppText>
          <AppText variant="bodyLg" weight="bold">
            {r.name}
          </AppText>
          <AppText variant="caption" tone="muted">
            On hand {qty(r.onHand, r.unit)}
            {r.reserved ? ` · ${qty(r.reserved, r.unit)} needed for events` : ''}
            {r.daysOfCover !== null ? ` · lasts ~${r.daysOfCover} days` : ''}
          </AppText>
        </View>
        {badge}
      </View>
      {r.suggestQty > 0 ? (
        <View className="mt-2 flex-row items-center justify-between rounded-tile bg-primary-soft px-4 py-2">
          <AppText variant="label" tone="primary" weight="medium">
            Buy {qty(r.suggestQty, r.unit)}
          </AppText>
          <AppText variant="caption" tone="primary">
            covers next 7 days
          </AppText>
        </View>
      ) : null}
    </Card>
  );
}

/** Stock: what to buy for the next 7 days (events + usual use), all items, and shortcuts. */
export default function Stock() {
  useTheme();
  const insets = useSafeAreaInsets();
  const { can } = useSession();
  const [f, setF] = useState<(typeof FILTERS)[number]['value']>('buy');
  const [q, setQ] = useState('');
  const { data, error, loading, refreshing, refresh } = useApi<{ items: StockRow[] }>('/v1/inventory/items?days=7');
  const items = (data?.items ?? []).filter((i) => (f === 'buy' ? i.status !== 'ok' : true)).filter((i) => !q || i.name.toLowerCase().includes(q.toLowerCase()));
  const manage = can('inventory.manage');
  return (
    <View className="flex-1 bg-background" style={{ paddingTop: insets.top + 8 }}>
      <FlatList
        data={items}
        keyExtractor={(i) => i.itemId}
        renderItem={({ item }) => <Row r={item} />}
        contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 140 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[color.primaryFill]} />}
        ListHeaderComponent={
          <View className="gap-4 pb-1">
            <AppText variant="headline" weight="bold">
              Kitchen stock
            </AppText>
            <ErrorBanner error={error} onRetry={refresh} />
            <View className="flex-row gap-2">
              {manage ? <IconTile icon="truck-delivery-outline" label="Stock in" onPress={() => router.push('/stock/move?type=purchase')} /> : null}
              {manage ? <IconTile icon="silverware-fork-knife" label="Issue" onPress={() => router.push('/stock/move?type=issue')} /> : null}
              <IconTile icon="clipboard-check-outline" label="Count" onPress={() => router.push('/stock/count')} />
            </View>
            <View className="flex-row gap-2">
              <IconTile icon="chart-bar" label="Fast & slow" onPress={() => router.push('/stock/movers')} />
              <IconTile icon="book-open-variant" label="Menus" onPress={() => router.push('/stock/packages')} />
              <IconTile icon="cart-outline" label="Orders" onPress={() => router.push('/stock/pos')} />
            </View>
            <Segmented options={FILTERS} value={f} onChange={setF} />
            <TextField label="Search items" icon="magnify" value={q} onChangeText={setQ} />
          </View>
        }
        ListEmptyComponent={
          loading ? <Pending error={error} onRetry={refresh} shape={['cards']} /> : f === 'buy' && data?.items.length ? (
            <EmptyState icon="check-decagram-outline" title="Nothing to buy" body="Stock covers the next 7 days of events and usual use." />
          ) : (
            <EmptyState icon="package-variant" title="No items yet" body="Add rice, oil, paneer… with an opening quantity." action={manage ? 'Add item' : undefined} onAction={() => router.push('/stock/new')} />
          )
        }
        ListFooterComponent={manage && data?.items.length ? <AppText variant="label" weight="bold" tone="primary" className="py-4 text-center" onPress={() => router.push('/stock/new')}>+ Add item</AppText> : undefined}
      />
    </View>
  );
}
