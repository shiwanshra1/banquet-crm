import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { AppText, BigButton, Card, Pending, Screen, TextField } from '@/components';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { invalidate, useApi } from '@/lib/store';
import { qty, UNIT_LABEL } from '@/lib/format';
import { useSubmit } from '@/lib/useSubmit';
import type { StockRow } from '@/lib/types';

/** Physical stock count: type what you see on the shelf; differences are saved as adjustments. */
export default function Count() {
  const { can } = useSession();
  const { data, error, refresh } = useApi<{ items: StockRow[] }>('/v1/inventory/items?days=7');
  const { run, busy } = useSubmit();
  const [counts, setCounts] = useState<Record<string, string>>({});
  const filled = Object.entries(counts).filter(([, v]) => v.trim() !== '' && Number(v) >= 0);
  const save = async () => {
    const r = await run(() => api.post<{ adjusted: { itemId: string; diff: number }[] }>('/v1/inventory/count', { counts: filled.map(([itemId, v]) => ({ itemId, counted: Number(v) })) }));
    if (r) {
      invalidate('/v1/inventory', '/v1/dashboard');
      router.back();
    }
  };
  if (!data) return <Screen title="Stock count"><Pending error={error} onRetry={refresh} shape={['line', 'counters']} /></Screen>;
  return (
    <Screen title="Stock count" subtitle={`${filled.length} of ${data.items.length} counted`} footer={can('inventory.manage') ? <BigButton icon="clipboard-check-outline" label="Save count" onPress={save} loading={busy} disabled={!filled.length} disabledReason="Type at least one count" /> : undefined}>
      <AppText tone="muted">Leave blank what you did not count. The app fixes the difference and keeps a record.</AppText>
      {data.items.map((i) => {
        const v = counts[i.itemId] ?? '';
        const diff = v.trim() === '' ? null : Number(v) - i.onHand;
        return (
          <Card key={i.itemId}>
            <View className="flex-row items-center gap-2">
              <View className="flex-1">
                <AppText weight="bold">{i.name}</AppText>
                <AppText variant="caption" tone="muted">App says {qty(i.onHand, i.unit)}</AppText>
                {diff !== null && Math.abs(diff) > 0.0005 ? <AppText variant="caption" weight="bold" tone={diff < 0 ? 'danger' : 'success'}>{diff > 0 ? '+' : ''}{qty(diff, i.unit)}</AppText> : null}
              </View>
              <View style={{ width: 130 }}>
                <TextField label={`Counted (${UNIT_LABEL[i.unit]})`} value={v} onChangeText={(t) => setCounts({ ...counts, [i.itemId]: t })} keyboardType="decimal-pad" />
              </View>
            </View>
          </Card>
        );
      })}
    </Screen>
  );
}
