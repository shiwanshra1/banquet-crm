import { View } from 'react-native';
import { router } from 'expo-router';
import { AppText, BigButton, Card, EmptyState, ErrorBanner, IconTile, Pending, PressScale, Screen, useToast } from '@/components';
import { color, elevation, useTheme } from '@/theme';
import { api, ApiFail } from '@/lib/api';
import { useSession } from '@/lib/session';
import { invalidate, useApi } from '@/lib/store';
import { formatINR, formatINRShort, many } from '@/lib/format';
import type { CafeTable, OrderOut } from '@/lib/types';

const mins = (iso: string) => Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));

/** Floor view: free tables in mint, busy ones in sun with running bill and time seated. Tap to open or continue. */
export default function Cafe() {
  useTheme();
  const { can } = useSession();
  const { data, error, refresh, refreshing } = useApi<{ tables: CafeTable[] }>('/v1/cafe/tables');
  const { data: today } = useApi<{ orders: OrderOut[]; salesPaise?: number }>('/v1/cafe/orders');
  const toast = useToast();
  const open = async (tableId?: string) => {
    try {
      const r = await api.post<{ id: string }>('/v1/cafe/orders', tableId ? { tableId } : { guestName: 'Takeaway' });
      invalidate('/v1/cafe');
      router.push(`/cafe/order/${r.id}`);
    } catch (e) {
      if (e instanceof ApiFail && e.code === 'table_busy' && e.details?.orderId) router.push(`/cafe/order/${String(e.details.orderId)}`);
      else toast({ message: e instanceof ApiFail ? e.message : 'Could not open the order.', tone: 'error' });
    }
  };
  const tables = data?.tables ?? [];
  const busy = tables.filter((t) => t.order).length;
  return (
    <Screen title="Cafe & restaurant" subtitle={data ? `${busy} of ${tables.length} tables busy` : undefined} onRefresh={refresh} refreshing={refreshing} footer={<BigButton icon="shopping-outline" label="New takeaway" onPress={() => void open()} />}>
      <ErrorBanner error={data ? error : null} onRetry={refresh} />
      <View className="flex-row gap-2">
        <IconTile icon="chef-hat" label="Kitchen" onPress={() => router.push('/cafe/kitchen')} />
        {can('inventory.manage') || can('org.manage') ? <IconTile icon="silverware-variant" label="Menu & tables" onPress={() => router.push('/cafe/setup')} /> : null}
        {today?.salesPaise !== undefined ? <IconTile icon="cash-register" label={`Today ${formatINRShort(today.salesPaise)}`} onPress={() => router.push('/cafe/sales')} /> : null}
      </View>
      {!data ? <Pending error={error} onRetry={refresh} shape={['tables']} /> : tables.length ? (
        <View className="flex-row flex-wrap gap-2">
          {tables.map((t) => (
            <PressScale
              key={t.id}
              tick
              onPress={() => (t.order ? router.push(`/cafe/order/${t.order.id}`) : void open(t.id))}
              accessibilityRole="button"
              accessibilityLabel={`Table ${t.name}, ${t.order ? 'busy' : 'free'}`}
              className="items-center justify-center gap-1 rounded-card border p-4"
              style={[{ width: '30.5%', minHeight: 104, backgroundColor: t.order ? color.warningSoft : color.successSoft, borderColor: t.order ? color.warningFill : color.border }, elevation.card]}
            >
              <AppText variant="title" weight="bold">{t.name}</AppText>
              {t.order ? (
                <>
                  <AppText variant="label" weight="bold" tone="warning">{formatINR(t.order.subtotalPaise)}</AppText>
                  <AppText variant="tag" tone="muted">{mins(t.order.openedAt)} min{t.order.unsent ? ` · ${t.order.unsent} not sent` : ''}</AppText>
                </>
              ) : (
                <AppText variant="tag" tone="success">Free · {t.seats} seats</AppText>
              )}
            </PressScale>
          ))}
        </View>
      ) : (
        <EmptyState icon="table-chair" title="No tables yet" body="Add tables and dishes to start taking orders." action={can('inventory.manage') || can('org.manage') ? 'Set up' : undefined} onAction={() => router.push('/cafe/setup')} />
      )}
      {(today?.orders ?? []).length ? (
        <Card title="Paid today" tag={many(today!.orders.length, 'bill')}>
          {today!.orders.slice(0, 5).map((o) => (
            <View key={o.id} className="flex-row py-1">
              <AppText className="flex-1">{o.tableName ?? o.guestName ?? 'Takeaway'} · {o.payMethod?.toUpperCase()}</AppText>
              <AppText weight="medium" tabular>{formatINR(o.totalPaise)}</AppText>
            </View>
          ))}
        </Card>
      ) : null}
    </Screen>
  );
}
