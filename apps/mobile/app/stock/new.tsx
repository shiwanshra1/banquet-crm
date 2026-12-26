import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { ITEM_CATEGORIES, UNITS } from '@atithi/shared';
import { BigButton, ChipPicker, Screen, TextField } from '@/components';
import { api } from '@/lib/api';
import { invalidate } from '@/lib/store';
import { rupeesToPaise, UNIT_LABEL } from '@/lib/format';
import { useSubmit } from '@/lib/useSubmit';

const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);

export default function NewItem() {
  const { run, busy, fields } = useSubmit();
  const [name, setName] = useState('');
  const [category, setCategory] = useState<(typeof ITEM_CATEGORIES)[number]>('grocery');
  const [unit, setUnit] = useState<(typeof UNITS)[number]>('kg');
  const [opening, setOpening] = useState('');
  const [reorder, setReorder] = useState('');
  const [cost, setCost] = useState('');
  const [shelf, setShelf] = useState('');
  const save = async () => {
    const r = await run(
      () => api.post<{ id: string }>('/v1/inventory/items', { name, category, unit, reorderLevel: Number(reorder) || 0, costPaise: rupeesToPaise(cost) ?? 0, shelfLifeDays: Number(shelf) || 0, openingQty: Number(opening) || 0 }),
      'Item added',
    );
    if (r) {
      invalidate('/v1/inventory', '/v1/dashboard');
      router.back();
    }
  };
  return (
    <Screen title="Add stock item" footer={<BigButton icon="content-save-outline" label="Save item" onPress={save} loading={busy} disabled={name.trim().length < 2} disabledReason="Enter the item name" />}>
      <TextField label="Item name" value={name} onChangeText={setName} placeholder="Basmati rice" error={fields.name} />
      <ChipPicker label="Category" options={ITEM_CATEGORIES.map((c) => ({ value: c, label: cap(c) }))} value={category} onChange={setCategory} scroll />
      <ChipPicker label="Counted in" options={UNITS.map((u) => ({ value: u, label: UNIT_LABEL[u]! }))} value={unit} onChange={setUnit} scroll />
      <View className="flex-row gap-2">
        <View className="flex-1"><TextField label={`In stock now (${UNIT_LABEL[unit]})`} value={opening} onChangeText={setOpening} keyboardType="decimal-pad" /></View>
        <View className="flex-1"><TextField label={`Cost per ${UNIT_LABEL[unit]}`} prefix="₹" value={cost} onChangeText={setCost} keyboardType="decimal-pad" error={fields.costPaise} /></View>
      </View>
      <View className="flex-row gap-2">
        <View className="flex-1"><TextField label="Warn me below" value={reorder} onChangeText={setReorder} keyboardType="decimal-pad" hint="Reorder level" /></View>
        <View className="flex-1"><TextField label="Shelf life (days)" value={shelf} onChangeText={setShelf} keyboardType="number-pad" hint="0 if it never expires" /></View>
      </View>
    </Screen>
  );
}
