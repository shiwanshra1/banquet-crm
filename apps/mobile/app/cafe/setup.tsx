import { useState } from 'react';
import { View } from 'react-native';
import { DIETS } from '@atithi/shared';
import { AppText, Badge, BigButton, Card, ChipPicker, ListRow, Pending, Screen, Segmented, Sheet, SwitchRow, TextField } from '@/components';
import { api } from '@/lib/api';
import { invalidate, useApi } from '@/lib/store';
import { formatINR, paiseToInput, rupeesToPaise, UNIT_LABEL } from '@/lib/format';
import { useSubmit } from '@/lib/useSubmit';
import type { CafeTable, MenuItemOut, StockRow } from '@/lib/types';

const DIET_LABEL: Record<string, string> = { veg: 'Veg', non_veg: 'Non-veg', jain: 'Jain', vegan: 'Vegan' };
type Dish = { id?: string; name: string; category: string; price: string; diet: (typeof DIETS)[number]; lines: Record<string, string>; active: boolean };

/** Cafe setup: tables (add many at once) and dishes with an optional recipe so sales use up stock. */
export default function CafeSetup() {
  const [tab, setTab] = useState<'menu' | 'tables'>('menu');
  const { data: mn } = useApi<{ menu: MenuItemOut[] }>('/v1/cafe/menu');
  const { data: tb, error, refresh } = useApi<{ tables: CafeTable[] }>('/v1/cafe/tables');
  const { data: it } = useApi<{ items: StockRow[] }>('/v1/inventory/items?days=7');
  const { run, busy } = useSubmit();
  const [dish, setDish] = useState<Dish | null>(null);
  const [tables, setTables] = useState<{ names: string; seats: string; zone: string } | null>(null);
  const items = it?.items ?? [];

  const saveDish = async () => {
    if (!dish) return;
    const body = { name: dish.name, category: dish.category.trim().toLowerCase() || 'other', pricePaise: rupeesToPaise(dish.price) ?? 0, diet: dish.diet, lines: Object.entries(dish.lines).filter(([, v]) => Number(v) > 0).map(([itemId, v]) => ({ itemId, qty: Number(v) })) };
    const ok = await run(async () => {
      const r = await (dish.id ? api.put(`/v1/cafe/menu/${dish.id}`, body) : api.post('/v1/cafe/menu', body));
      const was = mn?.menu.find((m) => m.id === dish.id)?.active;
      if (dish.id && was !== dish.active) await api.post(`/v1/cafe/menu/${dish.id}/${dish.active ? 'show' : 'hide'}`);
      return r;
    }, 'Dish saved');
    if (ok) {
      invalidate('/v1/cafe');
      setDish(null);
    }
  };
  /** "T1-T8" or "1, 2, Garden 1" → many tables. */
  const parseNames = (s: string) => {
    const range = s.trim().match(/^([A-Za-z ]*)(\d+)\s*-\s*\1?(\d+)$/);
    if (range) {
      const [, p, a, b] = range;
      return Array.from({ length: Math.min(60, Math.max(0, Number(b) - Number(a) + 1)) }, (_, i) => `${p}${Number(a) + i}`);
    }
    return s.split(',').map((x) => x.trim()).filter(Boolean);
  };
  const saveTables = async () => {
    if (!tables) return;
    const names = parseNames(tables.names);
    const ok = await run(() => api.post('/v1/cafe/tables', { tables: names.map((name) => ({ name, seats: Number(tables.seats) || 4, zone: tables.zone })) }), `${names.length} tables added`);
    if (ok) {
      invalidate('/v1/cafe');
      setTables(null);
    }
  };
  const removeTable = async (t: CafeTable) => {
    const ok = await run(() => api.del(`/v1/cafe/tables/${t.id}`), `Table ${t.name} removed`);
    if (ok) invalidate('/v1/cafe');
  };

  if (!mn || !tb) return <Screen title="Menu & tables"><Pending error={error} onRetry={refresh} shape={['segments', 'list']} /></Screen>;
  const cost = dish ? Object.entries(dish.lines).reduce((s, [iid, v]) => s + (Number(v) || 0) * (items.find((i) => i.itemId === iid)?.costPaise ?? 0), 0) : 0;
  return (
    <Screen
      title="Menu & tables"
      footer={tab === 'menu' ? <BigButton icon="plus" label="Add dish" onPress={() => setDish({ name: '', category: '', price: '', diet: 'veg', lines: {}, active: true })} /> : <BigButton icon="table-plus" label="Add tables" onPress={() => setTables({ names: 'T1-T6', seats: '4', zone: '' })} />}
    >
      <Segmented options={[{ value: 'menu', label: `Menu (${mn.menu.length})` }, { value: 'tables', label: `Tables (${tb.tables.length})` }]} value={tab} onChange={setTab} />
      {tab === 'menu'
        ? [...new Set(mn.menu.map((m) => m.category))].map((c) => (
            <Card key={c} title={c[0]!.toUpperCase() + c.slice(1)}>
              {mn.menu.filter((m) => m.category === c).map((m) => (
                <ListRow
                  key={m.id}
                  icon="silverware-variant"
                  title={m.name}
                  subtitle={`${formatINR(m.pricePaise)} · ${DIET_LABEL[m.diet]}${typeof m.foodCostPct === 'number' ? ` · food cost ${m.foodCostPct}%` : ''}${m.lines.length ? '' : ' · no recipe'}`}
                  right={m.active ? undefined : <Badge tone="grey" label="Hidden" />}
                  onPress={() => setDish({ id: m.id, name: m.name, category: m.category, price: paiseToInput(m.pricePaise), diet: m.diet as 'veg', lines: Object.fromEntries(m.lines.map((l) => [l.itemId, String(l.qty)])), active: m.active })}
                />
              ))}
            </Card>
          ))
        : (
          <Card>
            {tb.tables.map((t) => (
              <ListRow key={t.id} icon="table-furniture" title={t.name} subtitle={`${t.seats} seats${t.zone ? ` · ${t.zone}` : ''}${t.order ? ' · busy now' : ''}`} onPress={t.order ? undefined : () => void removeTable(t)} right={t.order ? undefined : <AppText variant="caption" tone="danger">Remove</AppText>} />
            ))}
            {!tb.tables.length ? <AppText tone="muted">No tables yet.</AppText> : null}
          </Card>
        )}
      <Sheet visible={!!dish} onClose={() => setDish(null)} title={dish?.id ? 'Edit dish' : 'Add dish'}>
        {dish ? (
          <>
            <TextField label="Dish" value={dish.name} onChangeText={(v) => setDish({ ...dish, name: v })} placeholder="Masala chai" />
            <View className="flex-row gap-2">
              <View className="flex-1"><TextField label="Section" value={dish.category} onChangeText={(v) => setDish({ ...dish, category: v })} placeholder="beverages" /></View>
              <View className="flex-1"><TextField label="Price" prefix="₹" value={dish.price} onChangeText={(v) => setDish({ ...dish, price: v })} keyboardType="decimal-pad" /></View>
            </View>
            <ChipPicker options={DIETS.map((d) => ({ value: d, label: DIET_LABEL[d]! }))} value={dish.diet} onChange={(v) => setDish({ ...dish, diet: v })} />
            {dish.id ? <SwitchRow title="On the menu today" subtitle="Turn off when sold out" value={dish.active} onChange={(v) => setDish({ ...dish, active: v })} /> : null}
            <AppText variant="label" weight="bold">Recipe per plate (optional)</AppText>
            {items.map((i) => (
              <View key={i.itemId} className="flex-row items-center gap-2">
                <AppText className="flex-1">{i.name}</AppText>
                <View style={{ width: 120 }}><TextField label={UNIT_LABEL[i.unit]!} value={dish.lines[i.itemId] ?? ''} onChangeText={(v) => setDish({ ...dish, lines: { ...dish.lines, [i.itemId]: v } })} keyboardType="decimal-pad" placeholder="0" /></View>
              </View>
            ))}
            {cost && rupeesToPaise(dish.price) ? <AppText variant="caption" tone="muted">Raw material {formatINR(Math.round(cost))} · food cost {Math.round((cost / rupeesToPaise(dish.price)!) * 1000) / 10}%</AppText> : null}
            <BigButton icon="content-save-outline" label="Save dish" onPress={saveDish} loading={busy} disabled={dish.name.trim().length < 2 || !rupeesToPaise(dish.price)} disabledReason="Name and price needed" />
          </>
        ) : null}
      </Sheet>
      <Sheet visible={!!tables} onClose={() => setTables(null)} title="Add tables">
        {tables ? (
          <>
            <TextField label="Names" value={tables.names} onChangeText={(v) => setTables({ ...tables, names: v })} hint={`“T1-T6” or “1, 2, Garden 1” → ${parseNames(tables.names).length} tables`} />
            <View className="flex-row gap-2">
              <View className="flex-1"><TextField label="Seats each" value={tables.seats} onChangeText={(v) => setTables({ ...tables, seats: v })} keyboardType="number-pad" /></View>
              <View className="flex-1"><TextField label="Area (optional)" value={tables.zone} onChangeText={(v) => setTables({ ...tables, zone: v })} placeholder="Terrace" /></View>
            </View>
            <BigButton icon="content-save-outline" label="Add tables" onPress={saveTables} loading={busy} disabled={!parseNames(tables.names).length} disabledReason="Type table names" />
          </>
        ) : null}
      </Sheet>
    </Screen>
  );
}
