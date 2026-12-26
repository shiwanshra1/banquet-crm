import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { AppText, BigButton, Card, ChipPicker, HoldToConfirm, Pending, Screen, TextField, TimeField } from '@/components';
import { useTheme } from '@/theme';
import { api } from '@/lib/api';
import { useApi } from '@/lib/store';
import { paiseToInput, rupeesToPaise } from '@/lib/format';
import { homesChanged, type HomeDetail } from '@/lib/homes';
import { useSubmit } from '@/lib/useSubmit';

interface Unit { roomId?: string; name: string; sleeps: string; rate: string }
const whole = (): Unit => ({ name: 'Whole home', sleeps: '4', rate: '' });
const blank = { name: '', address: '', wifiName: '', wifiPass: '', entryNote: '', rules: '', checkInTime: '14:00', checkOutTime: '11:00', fee: '', checklist: '' };

/** Add a home, or change one: let it whole or room by room, prices, and what the guest and the caretaker need to know. */
export default function EditHome() {
  useTheme();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { data, error, refresh } = useApi<HomeDetail>(id ? `/v1/homes/${id}` : null);
  const { run, busy, fields } = useSubmit();
  const [f, setF] = useState(blank);
  const [units, setUnits] = useState<Unit[]>([whole()]);
  const [how, setHow] = useState<'whole' | 'by_room'>('whole');
  const [ready, setReady] = useState(false);
  const set = (x: Partial<typeof blank>) => setF((o) => ({ ...o, ...x }));
  useEffect(() => {
    if (!data || ready) return;
    const h = data.home;
    setF({ name: h.name, address: h.address, wifiName: h.wifiName, wifiPass: h.wifiPass, entryNote: h.entryNote, rules: h.rules, checkInTime: h.checkInTime, checkOutTime: h.checkOutTime, fee: h.cleaningFeePaise ? paiseToInput(h.cleaningFeePaise) : '', checklist: h.checklist.join('\n') });
    setUnits(data.units.map((u) => ({ roomId: u.roomId, name: u.name, sleeps: String(u.sleeps), rate: paiseToInput(u.ratePaise) })));
    setHow(data.units.length > 1 ? 'by_room' : 'whole');
    setReady(true);
  }, [data, ready]);
  if (id && !ready) return <Screen title="Change this home"><Pending error={error} onRetry={refresh} shape={['form', 'fields', 'form']} /></Screen>;

  const change = (i: number, x: Partial<Unit>) => setUnits(units.map((u, j) => (j === i ? { ...u, ...x } : u)));
  const pick = (v: 'whole' | 'by_room') => {
    setHow(v);
    if (id) return;
    setUnits(v === 'whole' ? [whole()] : [{ name: 'Room 1', sleeps: '2', rate: '' }, { name: 'Room 2', sleeps: '2', rate: '' }]);
  };
  const bad = units.some((u) => !u.name.trim() || !rupeesToPaise(u.rate) || !(Number(u.sleeps) > 0));
  const save = async () => {
    const body = { name: f.name, address: f.address, wifiName: f.wifiName, wifiPass: f.wifiPass, entryNote: f.entryNote, rules: f.rules, checkInTime: f.checkInTime, checkOutTime: f.checkOutTime, cleaningFeePaise: rupeesToPaise(f.fee) ?? 0, checklist: f.checklist.split('\n').map((x) => x.trim()).filter((x) => x.length > 1) };
    const out = (u: Unit) => ({ name: u.name.trim(), sleeps: Number(u.sleeps), ratePaise: rupeesToPaise(u.rate) });
    const r = await run(async () => {
      if (!id) return api.post<{ id: string }>('/v1/homes', { ...body, units: units.map(out) });
      await api.patch(`/v1/homes/${id}`, body);
      for (const u of units) {
        const was = data?.units.find((x) => x.roomId === u.roomId);
        if (!u.roomId) await api.post(`/v1/homes/${id}/units`, out(u));
        else if (was && (was.name !== u.name.trim() || String(was.sleeps) !== u.sleeps || was.ratePaise !== rupeesToPaise(u.rate))) await api.patch(`/v1/homes/units/${u.roomId}`, out(u));
      }
      return { id };
    }, 'Saved');
    homesChanged();
    if (!r) return;
    if (id) router.back();
    else router.replace(`/homes/${r.id}`);
  };
  const dropUnit = async (i: number) => {
    const u = units[i]!;
    if (u.roomId && !(await run(() => api.del(`/v1/homes/units/${u.roomId}`), 'Removed'))) return;
    setUnits(units.filter((_, j) => j !== i));
    homesChanged();
  };
  const drop = async () => {
    if (await run(() => api.del(`/v1/homes/${id}`), 'Home removed')) { homesChanged(); router.dismissTo('/'); }
  };
  return (
    <Screen title={id ? 'Change this home' : 'Add a home'} footer={<BigButton icon="content-save-outline" label="Save" onPress={save} loading={busy} disabled={f.name.trim().length < 2 || bad} disabledReason="Write a name, and a price for each" testID="home-save" />}>
      <TextField label="Name of the home" value={f.name} onChangeText={(name) => set({ name })} placeholder="e.g. Lake Villa" error={fields.name} testID="home-name" />
      <TextField label="Address (optional)" value={f.address} onChangeText={(address) => set({ address })} multiline />
      {id ? null : <ChipPicker label="How do you let it?" options={[{ value: 'whole', label: 'Whole home' }, { value: 'by_room', label: 'Room by room' }]} value={how} onChange={pick} />}
      {units.map((u, i) => (
        <Card key={u.roomId ?? `new${i}`} quiet tag={how === 'whole' ? undefined : `Room ${i + 1}`}>
          <View className="gap-2">
            {how === 'whole' ? null : <TextField label="Name" value={u.name} onChangeText={(name) => change(i, { name })} />}
            <View className="flex-row gap-2">
              <View className="flex-1"><TextField label="Price per night" prefix="₹" value={u.rate} onChangeText={(rate) => change(i, { rate })} keyboardType="decimal-pad" testID={`rate-${i}`} /></View>
              <View className="flex-1"><TextField label="Sleeps" value={u.sleeps} onChangeText={(sleeps) => change(i, { sleeps })} keyboardType="number-pad" /></View>
            </View>
            {units.length > 1 ? <BigButton compact variant="soft" icon="delete-outline" label="Remove" onPress={() => void dropUnit(i)} /> : null}
          </View>
        </Card>
      ))}
      {how === 'by_room' ? <BigButton variant="secondary" icon="plus" label="Add another room" onPress={() => setUnits([...units, { name: `Room ${units.length + 1}`, sleeps: '2', rate: '' }])} /> : null}
      <View className="flex-row gap-2">
        <View className="flex-1"><TimeField label="Check in" value={f.checkInTime} onChange={(checkInTime) => set({ checkInTime })} error={fields.checkInTime} /></View>
        <View className="flex-1"><TimeField label="Check out" value={f.checkOutTime} onChange={(checkOutTime) => set({ checkOutTime })} error={fields.checkOutTime} /></View>
      </View>
      <TextField label="Cleaning fee for each stay (optional)" prefix="₹" value={f.fee} onChangeText={(fee) => set({ fee })} keyboardType="decimal-pad" />
      <View className="flex-row gap-2">
        <View className="flex-1"><TextField label="Wi-Fi name" value={f.wifiName} onChangeText={(wifiName) => set({ wifiName })} autoCapitalize="none" /></View>
        <View className="flex-1"><TextField label="Wi-Fi password" value={f.wifiPass} onChangeText={(wifiPass) => set({ wifiPass })} autoCapitalize="none" /></View>
      </View>
      <TextField label="How to get in (key, gate)" value={f.entryNote} onChangeText={(entryNote) => set({ entryNote })} multiline />
      <TextField label="House rules" value={f.rules} onChangeText={(rules) => set({ rules })} multiline />
      <TextField label="Cleaning jobs, one on each line" value={f.checklist} onChangeText={(checklist) => set({ checklist })} multiline hint="Leave empty to use the usual list" />
      {id ? (
        <>
          <AppText variant="caption" tone="muted">Removing a home hides it. Old guests, bills and earnings stay.</AppText>
          <HoldToConfirm label="Hold to remove this home" holdLabel="Keep holding…" onConfirm={() => void drop()} />
        </>
      ) : null}
    </Screen>
  );
}
