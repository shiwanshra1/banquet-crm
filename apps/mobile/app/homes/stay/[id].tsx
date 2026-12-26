import { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { addDays, daysBetween, HOME_SITE_LABEL, ID_TYPES, todayIST, type IsoDate } from '@atithi/shared';
import { AppText, Badge, BigButton, Card, ChipPicker, DateField, EmptyState, HoldToConfirm, Icon, IconTile, KeyValue, ListRow, Pending, PressScale, Screen, SearchBox, Sheet, SlideToConfirm, TextField } from '@/components';
import { color, useTheme } from '@/theme';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/store';
import { formatINR, many, paiseToInput, rupeesToPaise } from '@/lib/format';
import { homesChanged, stayDates, type HomeStay } from '@/lib/homes';
import { callPhone, whatsApp } from '@/lib/links';
import { useSubmit } from '@/lib/useSubmit';

const ID_LABEL: Record<string, string> = { aadhaar: 'Aadhaar', passport: 'Passport', driving_licence: 'Driving licence', voter_id: 'Voter ID', pan: 'PAN', other: 'Other' };
const PAY = [{ value: 'cash', label: 'Cash' }, { value: 'upi', label: 'UPI' }, { value: 'card', label: 'Card' }, { value: 'bank', label: 'Bank' }] as const;
type Edit = { guestName: string; guestPhone: string; guests: string; total: string; checkIn: IsoDate; checkOut: IsoDate };

/** How many of a dish: minus, number, plus. */
function Counter({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  return (
    <View className="flex-row items-center">
      <PressScale tick onPress={() => onChange(Math.max(0, value - 1))} disabled={!value} accessibilityRole="button" accessibilityLabel={`Less: ${label}`} className="h-12 w-12 items-center justify-center rounded-chip bg-surface-muted"><Icon name="minus" size={22} color={value ? color.primary : color.inkSubtle} /></PressScale>
      <AppText weight="bold" className="w-10 text-center" tabular>{String(value)}</AppText>
      <PressScale tick onPress={() => onChange(Math.min(50, value + 1))} accessibilityRole="button" accessibilityLabel={`More: ${label}`} className="h-12 w-12 items-center justify-center rounded-chip bg-primary-soft"><Icon name="plus" size={22} color={color.primary} /></PressScale>
    </View>
  );
}

/** One guest in one home: let them in, write their ID, add food, take money, check them out. */
export default function HomeStayPage() {
  useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { can } = useSession();
  const boss = can('org.manage');
  const { data: d, error, refresh, refreshing } = useApi<HomeStay>(`/v1/homes/stays/${id}`);
  const { data: food } = useApi<{ menu: { id: string; name: string; category: string; pricePaise: number }[] }>(d?.stay.status === 'in' ? '/v1/homes/menu' : null);
  const { run, busy, fields } = useSubmit();
  const [eat, setEat] = useState<Record<string, number> | null>(null);
  const [q, setQ] = useState('');
  const [pay, setPay] = useState<{ amount: string; method: string } | null>(null);
  const [proof, setProof] = useState<{ idType: string; idNumber: string } | null>(null);
  const [edit, setEdit] = useState<Edit | null>(null);
  if (!d) return <Screen title="Guest"><Pending error={error} onRetry={refresh} shape={['tags', 'tiles3', 'kv', 'list']} /></Screen>;
  const s = d.stay;
  const h = d.home;
  const live = s.status === 'reserved' || s.status === 'in';
  const save = async (fn: () => Promise<unknown>, ok: string, close?: () => void) => {
    const r = await run(fn, ok);
    if (r) { homesChanged(); close?.(); }
    return !!r;
  };
  const slide = async (action: 'in' | 'out') => {
    if (!(await save(() => api.post(`/v1/homes/stays/${id}/${action}`), action === 'in' ? 'Guest is in' : 'Checked out. The home now needs cleaning.'))) throw new Error('refused');
  };
  const saveEdit = async () => {
    if (!edit) return;
    const moved = edit.checkIn !== s.checkIn || edit.checkOut !== s.checkOut;
    await save(async () => {
      if (moved) await api.patch(`/v1/rooms/stays/${id}`, { ...(s.status === 'reserved' ? { checkIn: edit.checkIn } : {}), checkOut: edit.checkOut });
      return api.patch(`/v1/homes/stays/${id}`, { guestName: edit.guestName, guestPhone: edit.guestPhone.trim(), guests: Number(edit.guests) || 1, totalPaise: rupeesToPaise(edit.total) });
    }, 'Saved', () => setEdit(null));
  };
  const lines = Object.entries(eat ?? {}).filter(([, n]) => n > 0).map(([menuItemId, qty]) => ({ menuItemId, qty }));
  const sum = lines.reduce((t, l) => t + l.qty * (food?.menu.find((m) => m.id === l.menuItemId)?.pricePaise ?? 0), 0);
  const welcome = [`Namaste ${s.guestName.split(' ')[0]} ji, welcome to ${h.name}!`, h.address && `Address: ${h.address}`, `Check in after ${h.checkInTime}, check out by ${h.checkOutTime}.`, h.entryNote, h.wifiName && `Wi-Fi: ${h.wifiName}${h.wifiPass ? `, password: ${h.wifiPass}` : ''}`, h.rules].filter(Boolean).join('\n');
  return (
    <Screen title={s.guestName} subtitle={`${s.place} · ${stayDates(s)}`} onRefresh={refresh} refreshing={refreshing}
      footer={s.status === 'reserved' && s.checkIn <= todayIST() ? <SlideToConfirm key="in" label="Slide when the guest is in" onConfirm={() => slide('in')} />
        : s.status === 'in' ? <SlideToConfirm key="out" label="Slide to check out" onConfirm={() => slide('out')} />
          : s.status === 'out' ? <BigButton icon="spray-bottle" label="Clean the home" onPress={() => router.push(`/homes/clean/${s.roomId}`)} /> : null}>
      <View className="flex-row flex-wrap gap-2">
        <Badge tone={s.status === 'in' ? 'green' : s.status === 'reserved' ? 'blue' : 'grey'} label={{ reserved: 'Booked', in: 'Staying now', out: 'Left', cancelled: 'Cancelled' }[s.status]} />
        <Badge tone="lavender" label={HOME_SITE_LABEL[s.site]} />
        <Badge tone="blue" icon="account-group-outline" label={many(s.guests, 'guest')} />
        {live && !s.hasId ? <Badge tone="danger" label="ID missing" /> : null}
      </View>
      <View className="flex-row gap-2">
        <IconTile icon="phone-outline" label="Call" onPress={() => callPhone(s.guestPhone)} />
        {live ? <IconTile icon="whatsapp" label="Send address and Wi-Fi" onPress={() => whatsApp(s.guestPhone, welcome)} /> : null}
        {live ? <IconTile icon="card-account-details-outline" label={s.hasId ? 'Change ID' : 'Write ID'} onPress={() => setProof({ idType: 'aadhaar', idNumber: '' })} testID="write-id" /> : null}
        {live && boss ? <IconTile icon="pencil-outline" label="Change" onPress={() => setEdit({ guestName: s.guestName, guestPhone: s.guestPhone, guests: String(s.guests), total: paiseToInput(d.stayPaise), checkIn: s.checkIn as IsoDate, checkOut: s.checkOut as IsoDate })} testID="change-stay" /> : null}
      </View>

      <Card tag="Money">
        {boss ? <KeyValue k="Stay" v={formatINR(d.stayPaise ?? 0)} /> : null}
        {boss ? <KeyValue k="Total" v={formatINR(d.totalPaise ?? 0)} /> : null}
        {boss ? <KeyValue k="Paid" v={formatINR(d.paidPaise ?? 0)} tone="success" /> : null}
        <KeyValue k="To collect from the guest" v={formatINR(d.collectPaise)} bold tone={d.collectPaise ? 'danger' : 'success'} />
        {live ? <View className="mt-2"><BigButton compact variant="soft" icon="cash-plus" label="Take payment" onPress={() => setPay({ amount: d.collectPaise ? paiseToInput(d.collectPaise) : '', method: 'upi' })} testID="take-payment" /></View> : null}
        {boss && s.status === 'out' ? <View className="mt-2"><BigButton compact variant="secondary" icon="receipt-text-outline" label="Bill: print or share" onPress={() => router.push(`/folio/${id}`)} /></View> : null}
      </Card>

      <Card tag="Food and extras" right={s.status === 'in' ? <BigButton compact variant="soft" icon="silverware-fork-knife" label="Add food" onPress={() => { setQ(''); setEat({}); }} testID="add-food" /> : undefined}>
        {d.extras.length ? d.extras.map((x, i) => (
          <ListRow key={x.id ?? i} icon="silverware-fork-knife" title={x.description} right={
            <View className="flex-row items-center gap-2">
              <AppText weight="bold" tabular>{formatINR(x.amountPaise)}</AppText>
              {boss && x.id && s.status === 'in' ? <BigButton compact variant="soft" icon="close" label="Remove" onPress={() => void save(() => api.post(`/v1/hotel/charges/${x.id}/void`, { reason: 'Added by mistake' }), 'Removed')} /> : null}
            </View>
          } />
        )) : <AppText tone="muted">{s.status === 'in' ? 'Nothing added yet.' : 'Food can be added while the guest is staying.'}</AppText>}
      </Card>

      <Card tag="For the guest" quiet>
        <KeyValue k="Check in" v={h.checkInTime} />
        <KeyValue k="Check out" v={h.checkOutTime} />
        {h.wifiName ? <KeyValue k="Wi-Fi" v={h.wifiName} /> : null}
        {h.wifiPass ? <KeyValue k="Wi-Fi password" v={h.wifiPass} /> : null}
        {h.entryNote ? <AppText variant="caption" tone="muted" className="mt-1">{h.entryNote}</AppText> : null}
      </Card>
      {boss && s.status === 'reserved' ? <HoldToConfirm label="Hold to cancel this booking" holdLabel="Keep holding…" icon="close-circle-outline" onConfirm={() => void save(() => api.post(`/v1/homes/stays/${id}/cancelled`), 'Booking cancelled', () => router.back())} /> : null}

      <Sheet visible={!!eat} onClose={() => setEat(null)} title="Add food">
        {eat && food?.menu.length ? (
          <>
            {food.menu.length > 8 ? <SearchBox value={q} onChange={setQ} placeholder="Find a dish" /> : null}
            {food.menu.filter((m) => m.name.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 30).map((m) => (
              <View key={m.id} className="flex-row items-center gap-2 py-1">
                <View className="flex-1"><AppText weight="medium">{m.name}</AppText><AppText variant="caption" tone="muted">{formatINR(m.pricePaise)}</AppText></View>
                <Counter label={m.name} value={eat[m.id] ?? 0} onChange={(n) => setEat({ ...eat, [m.id]: n })} />
              </View>
            ))}
            <BigButton icon="plus" label={sum ? `Add ${formatINR(sum)} to the bill` : 'Add to the bill'} loading={busy} disabled={!lines.length} disabledReason="Choose a dish" onPress={() => void save(() => api.post(`/v1/homes/stays/${id}/food`, { lines }), 'Added to the bill', () => setEat(null))} testID="food-save" />
          </>
        ) : <EmptyState icon="silverware-fork-knife" title="No dishes yet" body="The owner adds dishes and prices in Menu, Food menu." />}
      </Sheet>
      <Sheet visible={!!pay} onClose={() => setPay(null)} title="Take payment">
        {pay ? (
          <>
            <TextField label="Amount" prefix="₹" value={pay.amount} onChangeText={(v) => setPay({ ...pay, amount: v })} keyboardType="decimal-pad" error={fields.amountPaise} />
            <ChipPicker options={PAY} value={pay.method as 'cash'} onChange={(v) => setPay({ ...pay, method: v })} />
            <BigButton variant="success" icon="check" label="Save payment" loading={busy} disabled={!rupeesToPaise(pay.amount)} disabledReason="Enter the amount" onPress={() => void save(() => api.post(`/v1/homes/stays/${id}/payments`, { amountPaise: rupeesToPaise(pay.amount), method: pay.method }), 'Payment recorded', () => setPay(null))} testID="pay-save" />
          </>
        ) : null}
      </Sheet>
      <Sheet visible={!!proof} onClose={() => setProof(null)} title="Guest ID">
        {proof ? (
          <>
            <ChipPicker options={ID_TYPES.map((t) => ({ value: t as string, label: ID_LABEL[t] ?? t }))} value={proof.idType} onChange={(v) => setProof({ ...proof, idType: v })} />
            <TextField label="ID number" value={proof.idNumber} onChangeText={(v) => setProof({ ...proof, idNumber: v })} autoCapitalize="characters" error={fields.idNumber} />
            <AppText variant="caption" tone="muted">Type the number. Do not take a photo of the card.</AppText>
            <BigButton icon="content-save-outline" label="Save" loading={busy} disabled={proof.idNumber.trim().length < 4} disabledReason="Enter the ID number" onPress={() => void save(() => api.post(`/v1/homes/stays/${id}/id`, proof), 'Saved', () => setProof(null))} testID="id-save" />
          </>
        ) : null}
      </Sheet>
      <Sheet visible={!!edit} onClose={() => setEdit(null)} title="Change this booking">
        {edit ? (
          <>
            <TextField label="Guest name" value={edit.guestName} onChangeText={(v) => setEdit({ ...edit, guestName: v })} error={fields.guestName} />
            <TextField label="Mobile (optional)" value={edit.guestPhone} onChangeText={(v) => setEdit({ ...edit, guestPhone: v })} keyboardType="phone-pad" error={fields.guestPhone} />
            <View className="flex-row gap-2">
              {s.status === 'reserved' ? <View className="flex-1"><DateField label="Check in" value={edit.checkIn} onChange={(v) => setEdit({ ...edit, checkIn: v, checkOut: edit.checkOut <= v ? addDays(v, 1) : edit.checkOut })} /></View> : null}
              <View className="flex-1"><DateField label="Check out" value={edit.checkOut} onChange={(v) => setEdit({ ...edit, checkOut: v })} error={fields.checkOut} /></View>
            </View>
            <View className="flex-row gap-2">
              <View className="flex-1"><TextField label="How many guests" value={edit.guests} onChangeText={(v) => setEdit({ ...edit, guests: v })} keyboardType="number-pad" /></View>
              <View className="flex-1"><TextField label="Money for the stay" prefix="₹" value={edit.total} onChangeText={(v) => setEdit({ ...edit, total: v })} keyboardType="decimal-pad" hint={many(Math.max(0, daysBetween(edit.checkIn, edit.checkOut)), 'night')} /></View>
            </View>
            <BigButton icon="content-save-outline" label="Save" loading={busy} disabled={edit.guestName.trim().length < 2 || edit.checkOut <= edit.checkIn} disabledReason="Check the name and dates" onPress={saveEdit} testID="stay-save" />
          </>
        ) : null}
      </Sheet>
    </Screen>
  );
}
