import { useState } from 'react';
import { View } from 'react-native';
import { AppText, Badge, BigButton, Card, ChipPicker, EmptyState, Icon, KeyValue, Pending, PressScale, Screen, Sheet, TextField } from '@/components';
import { color, useTheme } from '@/theme';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { invalidate, useApi } from '@/lib/store';
import { formatINR, paiseToInput, rupeesToPaise, UNIT_LABEL, many } from '@/lib/format';
import { useSubmit } from '@/lib/useSubmit';
import type { PackageOut, StockRow } from '@/lib/types';

const KINDS = [
  { value: 'veg', label: 'Veg' },
  { value: 'non_veg', label: 'Non-veg' },
  { value: 'jain', label: 'Jain' },
  { value: 'mixed', label: 'Mixed' },
] as const;

/** Menu packages with per-plate recipes: drive stock reservations, kitchen sheets and food-cost %. */
export default function Packages() {
  useTheme();
  const { can } = useSession();
  const { data, error, refresh } = useApi<{ packages: PackageOut[] }>('/v1/inventory/packages');
  const { data: it } = useApi<{ items: StockRow[] }>('/v1/inventory/items?days=7');
  const { run, busy } = useSubmit();
  const [edit, setEdit] = useState<{ id?: string; name: string; kind: (typeof KINDS)[number]['value']; plate: string; lines: Record<string, string> } | null>(null);
  const items = it?.items ?? [];
  const open = (p?: PackageOut) =>
    setEdit(p ? { id: p.id, name: p.name, kind: p.kind as 'veg', plate: paiseToInput(p.platePaise), lines: Object.fromEntries(p.lines.map((l) => [l.itemId, String(l.qtyPerPlate)])) } : { name: '', kind: 'veg', plate: '', lines: {} });
  const save = async () => {
    if (!edit) return;
    const body = { name: edit.name, kind: edit.kind, platePaise: rupeesToPaise(edit.plate) ?? 0, lines: Object.entries(edit.lines).filter(([, v]) => Number(v) > 0).map(([itemId, v]) => ({ itemId, qtyPerPlate: Number(v) })) };
    const ok = await run(() => (edit.id ? api.put(`/v1/inventory/packages/${edit.id}`, body) : api.post('/v1/inventory/packages', body)), 'Menu saved');
    if (ok) {
      invalidate('/v1/inventory');
      setEdit(null);
    }
  };
  if (!data) return <Screen title="Menus & recipes"><Pending error={error} onRetry={refresh} shape={['cards']} /></Screen>;
  const cost = edit ? Object.entries(edit.lines).reduce((s, [id, v]) => s + (Number(v) || 0) * (items.find((i) => i.itemId === id)?.costPaise ?? 0), 0) : 0;
  return (
    <Screen title="Menus & recipes" footer={can('inventory.manage') ? <BigButton icon="plus" label="New menu" onPress={() => open()} /> : undefined}>
      {data.packages.length ? null : <EmptyState icon="book-open-variant" title="No menus yet" body="Add a menu with raw material per plate. Bookings with a menu reserve stock automatically." />}
      {data.packages.map((p) => (
        <Card key={p.id} title={p.name} tag={`${KINDS.find((k) => k.value === p.kind)?.label} · ${formatINR(p.platePaise)} per plate`} onPress={can('inventory.manage') ? () => open(p) : undefined}>
          <View className="flex-row items-center gap-2">
            <Badge tone={p.foodCostPct !== null && p.foodCostPct > 35 ? 'peach' : 'green'} icon="chart-pie" label={`Food cost ${p.foodCostPct ?? '—'}%`} />
            <AppText variant="caption" tone="muted" className="flex-1">{formatINR(p.foodCostPaise)} raw material / plate · {many(p.lines.length, 'item')}</AppText>
          </View>
        </Card>
      ))}
      <Sheet visible={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Edit menu' : 'New menu'}>
        {edit ? (
          <>
            <TextField label="Menu name" value={edit.name} onChangeText={(v) => setEdit({ ...edit, name: v })} placeholder="Silver veg" />
            <ChipPicker options={KINDS} value={edit.kind} onChange={(v) => setEdit({ ...edit, kind: v })} />
            <TextField label="Price per plate" prefix="₹" value={edit.plate} onChangeText={(v) => setEdit({ ...edit, plate: v })} keyboardType="decimal-pad" />
            <AppText variant="label" weight="bold">Raw material per plate</AppText>
            {items.map((i) => (
              <View key={i.itemId} className="flex-row items-center gap-2">
                <AppText className="flex-1">{i.name}</AppText>
                <View style={{ width: 130 }}>
                  <TextField label={UNIT_LABEL[i.unit]!} value={edit.lines[i.itemId] ?? ''} onChangeText={(v) => setEdit({ ...edit, lines: { ...edit.lines, [i.itemId]: v } })} keyboardType="decimal-pad" placeholder="0" />
                </View>
              </View>
            ))}
            {!items.length ? <AppText tone="muted">Add stock items first.</AppText> : null}
            <KeyValue k="Raw material per plate" v={formatINR(Math.round(cost))} bold />
            {rupeesToPaise(edit.plate) ? <KeyValue k="Food cost" v={`${Math.round((cost / rupeesToPaise(edit.plate)!) * 1000) / 10}%`} /> : null}
            <BigButton icon="content-save-outline" label="Save menu" onPress={save} loading={busy} disabled={edit.name.trim().length < 2} disabledReason="Name the menu" />
          </>
        ) : null}
        <PressScale onPress={() => setEdit(null)} className="items-center py-2"><Icon name="chevron-down" size={24} color={color.inkSubtle} /></PressScale>
      </Sheet>
    </Screen>
  );
}
