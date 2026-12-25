import { useEffect } from 'react';
import { View } from 'react-native';
import { AppText, BigButton, Card, EmptyState, Pending, Screen, useToast } from '@/components';
import { color, useTheme } from '@/theme';
import { api } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { invalidate, useApi } from '@/lib/store';

interface Line { id: string; orderId: string; tableName?: string; name: string; qty: number; note: string; createdAt: string }

/** Kitchen display: orders sent from tables, oldest first. Refreshes every 20 seconds; tap Served when it leaves the pass. */
export default function Kitchen() {
  useTheme();
  const { data, refresh, refreshing, error } = useApi<{ lines: Line[] }>('/v1/cafe/kitchen');
  const toast = useToast();
  useEffect(() => {
    const t = setInterval(() => void refresh(), 20_000);
    return () => clearInterval(t);
  }, [refresh]);
  const served = async (l: Line) => {
    haptic('success');
    try {
      await api.post(`/v1/cafe/kitchen/${l.id}/served`);
      invalidate('/v1/cafe');
    } catch {
      toast({ message: 'Could not update.', tone: 'error' });
    }
  };
  const groups = new Map<string, Line[]>();
  for (const l of data?.lines ?? []) groups.set(l.orderId, [...(groups.get(l.orderId) ?? []), l]);
  return (
    <Screen title="Kitchen" subtitle={data ? `${data.lines.length} dishes waiting` : undefined} onRefresh={refresh} refreshing={refreshing}>
      {!data ? <Pending error={error} onRetry={refresh} shape={['list']} /> : groups.size ? (
        [...groups.values()].map((ls) => {
          const age = Math.round((Date.now() - Date.parse(ls[0]!.createdAt)) / 60_000);
          return (
            <Card key={ls[0]!.orderId} title={ls[0]!.tableName ?? 'Takeaway'} tag={`${age} min ago`} style={age >= 15 ? { backgroundColor: color.warningSoft } : undefined}>
              {ls.map((l) => (
                <View key={l.id} className="flex-row items-center gap-2 border-b border-border py-2">
                  <AppText variant="title" weight="bold" style={{ width: 44 }}>{l.qty}×</AppText>
                  <View className="flex-1">
                    <AppText weight="bold">{l.name}</AppText>
                    {l.note ? <AppText variant="caption" tone="warning">{l.note}</AppText> : null}
                  </View>
                  <BigButton compact variant="success" icon="check" label="Served" onPress={() => void served(l)} />
                </View>
              ))}
            </Card>
          );
        })
      ) : (
        <EmptyState icon="chef-hat" title="Nothing waiting" body="New orders appear here when a waiter taps “Send to kitchen”." />
      )}
    </Screen>
  );
}
