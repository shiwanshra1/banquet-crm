import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useKeepAwake } from 'expo-keep-awake';
import { AppText, BigButton, Card, EmptyState, Pending, Screen, Sheet, SwitchRow, useToast } from '@/components';
import { color, useTheme } from '@/theme';
import { api } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { useSession } from '@/lib/session';
import { many } from '@/lib/format';
import { invalidate, useApi } from '@/lib/store';
import type { MenuItemOut } from '@/lib/types';

interface Line { id: string; orderId: string; tableName?: string; name: string; qty: number; note: string; createdAt: string }

/** Kitchen display: orders sent from tables, oldest first. Refreshes every 20 seconds; tap Served when it leaves the pass. */
export default function Kitchen() {
  useTheme();
  useKeepAwake();
  const { data, refresh, refreshing, error } = useApi<{ lines: Line[] }>('/v1/cafe/kitchen');
  const toast = useToast();
  const { can } = useSession();
  const [sold, setSold] = useState(false);
  const { data: mn } = useApi<{ menu: MenuItemOut[] }>(sold ? '/v1/cafe/menu' : null);
  const flip = async (m: MenuItemOut) => {
    try {
      await api.post(`/v1/cafe/menu/${m.id}/${m.active ? 'hide' : 'show'}`);
      invalidate('/v1/cafe/menu');
    } catch {
      toast({ message: 'Could not update.', tone: 'error' });
    }
  };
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
    <Screen title="Kitchen" subtitle={data ? `${many(data.lines.length, 'dish', 'dishes')} waiting` : undefined} onRefresh={refresh} refreshing={refreshing} footer={can('inventory.manage') ? <BigButton variant="secondary" icon="food-off-outline" label="Mark a dish sold out" onPress={() => setSold(true)} testID="sold-out" /> : undefined}>
      {!data ? <Pending error={error} onRetry={refresh} shape={['tickets']} /> : groups.size ? (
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
      <Sheet visible={sold} onClose={() => setSold(false)} title="What can guests order?">
        {mn ? mn.menu.map((m) => <SwitchRow key={m.id} title={m.name} subtitle={m.active ? undefined : 'Sold out'} value={m.active} onChange={() => void flip(m)} />) : <Pending error={null} onRetry={() => undefined} shape={['rows']} />}
      </Sheet>
    </Screen>
  );
}
