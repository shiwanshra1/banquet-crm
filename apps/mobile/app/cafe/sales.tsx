import { useState } from 'react';
import { todayIST, type IsoDate } from '@atithi/shared';
import { AppText, Card, DateField, EmptyState, KeyValue, Pending, Screen } from '@/components';
import { useApi } from '@/lib/store';
import { formatINR, many } from '@/lib/format';
import type { OrderOut } from '@/lib/types';

/** Day close: sales by payment method and every bill. */
export default function Sales() {
  const [date, setDate] = useState<IsoDate>(todayIST());
  const { data, error, refresh } = useApi<{ orders: OrderOut[]; salesPaise?: number; byMethod?: Record<string, number> }>(`/v1/cafe/orders?date=${date}`);
  return (
    <Screen title="Cafe sales">
      <DateField label="Day" value={date} onChange={setDate} allowPast />
      {!data ? <Pending error={error} onRetry={refresh} shape={['total', 'rows']} /> : (
        <>
          <Card quiet>
            <AppText variant="tag" tone="muted" caps>Total incl. GST</AppText>
            <AppText variant="display" weight="bold">{formatINR(data.salesPaise ?? 0)}</AppText>
            {Object.entries(data.byMethod ?? {}).map(([m, v]) => <KeyValue key={m} k={m.toUpperCase()} v={formatINR(v)} />)}
          </Card>
          {data.orders.length ? (
            <Card title={many(data.orders.length, 'bill')}>
              {data.orders.map((o) => (
                <KeyValue key={o.id} k={`${new Date(o.closedAt ?? o.openedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })} · ${o.tableName ?? 'Takeaway'} · ${o.lines.reduce((s, l) => s + l.qty, 0)} items`} v={formatINR(o.totalPaise)} />
              ))}
            </Card>
          ) : (
            <EmptyState icon="receipt" title="No bills on this day" />
          )}
        </>
      )}
    </Screen>
  );
}
