import { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { addDays, todayIST, WASTAGE_REASONS, type IsoDate } from '@atithi/shared';
import { AppText, BigButton, Card, ChipPicker, DateField, Icon, Pending, PressScale, Screen, Segmented, TextField } from '@/components';
import { color, useTheme } from '@/theme';
import { api, ApiFail } from '@/lib/api';
import { invalidate, useApi } from '@/lib/store';
import { qty, rupeesToPaise, SLOT_LABEL, UNIT_LABEL } from '@/lib/format';
import { useSubmit } from '@/lib/useSubmit';
import type { Booking, StockRow } from '@/lib/types';

type T = 'purchase' | 'issue' | 'wastage' | 'return';
const TITLE: Record<T, string> = { purchase: 'Stock in', issue: 'Issue to kitchen', wastage: 'Wastage', return: 'Return to store' };

/** Several items in one go: tap items, type quantities, save once (one batch on the server). */
export default function Move() {
  useTheme();
  const p = useLocalSearchParams<{ type?: T; itemId?: string }>();
  const [type, setType] = useState<T>(p.type ?? 'purchase');
  const { data, error, refresh } = useApi<{ items: StockRow[] }>('/v1/inventory/items?days=7');
  const today = todayIST();
  const { data: ev } = useApi<{ bookings: Booking[] }>(`/v1/bookings?from=${addDays(today, -2)}&to=${addDays(today, 3)}`);
  const { run, busy } = useSubmit();
  const [lines, setLines] = useState<Record<string, { qty: string; cost: string; expires?: IsoDate }>>(p.itemId ? { [p.itemId]: { qty: '', cost: '' } } : {});
  const [bookingId, setBookingId] = useState<string>();
  const [reason, setReason] = useState<(typeof WASTAGE_REASONS)[number]>('spoiled');
  const [q, setQ] = useState('');
  const [short, setShort] = useState<string>();
  const items = data?.items ?? [];
  const chosen = items.filter((i) => lines[i.itemId]);
  const others = items.filter((i) => !lines[i.itemId] && (!q || i.name.toLowerCase().includes(q.toLowerCase())));

  const save = async () => {
    setShort(undefined);
    const moves = chosen.filter((i) => Number(lines[i.itemId]!.qty) > 0).map((i) => {
      const l = lines[i.itemId]!;
      return { itemId: i.itemId, type, qty: Number(l.qty), unitCostPaise: type === 'purchase' ? rupeesToPaise(l.cost) : undefined, bookingId: type === 'issue' || type === 'return' ? bookingId : undefined, reason: type === 'wastage' ? reason : undefined, expiresOn: l.expires, note: '' };
    });
    try {
      const ok = await run(async () => {
        try {
          return await api.post('/v1/inventory/moves', { moves });
        } catch (e) {
          if (e instanceof ApiFail && e.code === 'not_enough_stock') setShort(String(e.details?.itemId ?? ''));
          throw e;
        }
      }, `${moves.length} item${moves.length > 1 ? 's' : ''} saved`);
      if (ok) {
        invalidate('/v1/inventory', '/v1/dashboard');
        router.back();
      }
    } catch {
      /* toast already shown */
    }
  };

  return (
    <Screen title={TITLE[type]} footer={<BigButton icon="content-save-outline" label={chosen.length ? `Save ${chosen.length} item${chosen.length === 1 ? '' : 's'}` : 'Save'} onPress={save} loading={busy} disabled={!chosen.some((i) => Number(lines[i.itemId]!.qty) > 0)} disabledReason="Pick an item and type the quantity" />}>
      <Segmented options={[{ value: 'purchase', label: 'In' }, { value: 'issue', label: 'Issue' }, { value: 'wastage', label: 'Waste' }, { value: 'return', label: 'Return' }]} value={type} onChange={setType} />
      {type === 'issue' || type === 'return' ? (
        <ChipPicker label="For which event? (helps spot leakage)" options={(ev?.bookings ?? []).map((b) => ({ value: b.id, label: `${b.title.slice(0, 22)} · ${b.date.slice(5)} ${SLOT_LABEL[b.slot]?.[0]}` }))} value={bookingId} onChange={(v) => setBookingId(v === bookingId ? undefined : v)} scroll />
      ) : null}
      {type === 'wastage' ? <ChipPicker label="Reason" options={WASTAGE_REASONS.map((r) => ({ value: r, label: r[0]!.toUpperCase() + r.slice(1) }))} value={reason} onChange={setReason} /> : null}
      {chosen.map((i) => {
        const l = lines[i.itemId]!;
        const set = (patch: Partial<typeof l>) => setLines({ ...lines, [i.itemId]: { ...l, ...patch } });
        return (
          <Card key={i.itemId} title={i.name} tag={`On hand ${qty(i.onHand, i.unit)}`} quiet right={
            <PressScale onPress={() => { const n = { ...lines }; delete n[i.itemId]; setLines(n); }} accessibilityRole="button" accessibilityLabel="Remove" className="h-10 w-10 items-center justify-center">
              <Icon name="close" size={22} color={color.inkMuted} />
            </PressScale>
          }>
            <View className="gap-2">
              <View className="flex-row gap-2">
                <View className="flex-1"><TextField label={`Quantity (${UNIT_LABEL[i.unit]})`} value={l.qty} onChangeText={(v) => set({ qty: v })} keyboardType="decimal-pad" autoFocus error={short === i.itemId ? `Only ${qty(i.onHand, i.unit)} in stock` : undefined} /></View>
                {type === 'purchase' ? <View className="flex-1"><TextField label={`Cost per ${UNIT_LABEL[i.unit]}`} prefix="₹" value={l.cost} onChangeText={(v) => set({ cost: v })} keyboardType="decimal-pad" placeholder={String(i.costPaise / 100)} /></View> : null}
              </View>
              {type === 'purchase' && i.shelfLifeDays ? <DateField label="Expires on" value={l.expires ?? addDays(today, i.shelfLifeDays)} onChange={(d) => set({ expires: d })} /> : null}
            </View>
          </Card>
        );
      })}
      <AppText variant="label" weight="bold" tone="muted">{chosen.length ? 'Add more items' : 'Pick items'}</AppText>
      <TextField label="Search" icon="magnify" value={q} onChangeText={setQ} />
      <View className="flex-row flex-wrap gap-2">
        {others.slice(0, 40).map((i) => (
          <PressScale key={i.itemId} tick onPress={() => setLines({ ...lines, [i.itemId]: { qty: i.status !== 'ok' && type === 'purchase' && i.suggestQty ? String(i.suggestQty) : '', cost: '', expires: i.shelfLifeDays ? addDays(today, i.shelfLifeDays) : undefined } })} accessibilityRole="button" className="flex-row items-center gap-1 rounded-chip border border-border bg-surface px-4" style={{ minHeight: 44 }}>
            <Icon name="plus" size={16} color={color.primary} />
            <AppText variant="label" weight="medium">{i.name}</AppText>
          </PressScale>
        ))}
      </View>
      {!data ? <Pending error={error} onRetry={refresh} shape={['chips']} /> : !items.length ? <BigButton variant="secondary" icon="plus" label="Add your first item" onPress={() => router.push('/stock/new')} /> : null}
    </Screen>
  );
}
