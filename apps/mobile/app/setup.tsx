import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { OUTLET_TYPES, STOCK_OUTLETS } from '@atithi/shared';
import { AppText, Badge, BigButton, Card, ChipPicker, Divider, Icon, ListRow, Pending, PressScale, Ring, Screen, Sheet, SwitchRow, TextField } from '@/components';
import { color, useTheme } from '@/theme';
import { api } from '@/lib/api';
import { invalidate, useApi } from '@/lib/store';
import { formatINR, paiseToInput, rupeesToPaise } from '@/lib/format';
import { useSubmit } from '@/lib/useSubmit';
import { useToast } from '@/components/Toast';
import { OUTLET_ICON, OUTLET_LABEL } from '@/lib/labels3';
import type { OrgFull, Outlet, RoomType } from '@/lib/types3';
import type { IconName } from '@/components';

const STEPS: { step: string; icon: IconName; title: string; sub: string }[] = [
  { step: 'profile', icon: 'office-building-outline', title: 'Property details', sub: 'Legal name, address, GST, check-in time, targets' },
  { step: 'outlets', icon: 'storefront-outline', title: 'Outlets', sub: 'Restaurant, cafe, banquet, bar… and who shares a kitchen' },
  { step: 'room_types', icon: 'bed-king-outline', title: 'Room types & rates', sub: 'Deluxe, Suite… base and weekend rate' },
  { step: 'rooms', icon: 'floor-plan', title: 'Floors & rooms', sub: '“5 floors, 10 rooms each” in one go' },
  { step: 'halls', icon: 'party-popper', title: 'Banquet halls & lawns', sub: 'Capacity and rent' },
  { step: 'departments', icon: 'account-group-outline', title: 'Staff & departments', sub: 'Add staff, or import from Excel' },
  { step: 'stock', icon: 'package-variant', title: 'Stock items', sub: 'Groceries, linen, liquor — import from Excel' },
  { step: 'team', icon: 'account-key-outline', title: 'Team logins', sub: 'Property code, roles and approvals' },
];
type Profile = Record<'legalName' | 'address' | 'state' | 'pincode' | 'email' | 'checkInTime' | 'checkOutTime' | 'reviewUrl' | 'discountLimitPct' | 'pettyCash' | 'target' | 'gstLow' | 'gstHigh' | 'gstThreshold' | 'cp' | 'map' | 'ap', string>;
type NewOutlet = { name: string; type: string; share: boolean; target: string };

/** First-run setup: a checklist the owner can do in any order; each step opens its own sheet. */
export default function Setup() {
  useTheme();
  const { data, refresh, refreshing, error } = useApi<OrgFull>('/v1/org');
  const { data: ol } = useApi<{ outlets: Outlet[] }>('/v1/org/outlets');
  const { data: rt } = useApi<{ roomTypes: RoomType[] }>('/v1/hotel/room-types');
  const { run, busy, fields } = useSubmit();
  const toast = useToast();
  const [sheet, setSheet] = useState<string | null>(null);
  const [p, setP] = useState<Profile | null>(null);
  const [outs, setOuts] = useState<NewOutlet[]>([]);
  const [type, setType] = useState({ name: '', beds: 'King bed', base: '', weekend: '', extraBed: '', maxAdults: '2' });
  const [plan, setPlan] = useState({ fromFloor: '1', floors: '3', perFloor: '10', typeId: '' });
  const after = () => invalidate('/v1/org', '/v1/hotel', '/v1/rooms', '/v1/command');

  const openStep = (s: string) => {
    if (s === 'halls') return router.push('/settings');
    if (s === 'departments') return router.push('/hr');
    if (s === 'stock') return router.push('/io');
    if (s === 'team') return router.push('/team');
    if (s === 'profile' && data) {
      const o = data.org;
      setP({
        legalName: o.legalName, address: o.address, state: o.state, pincode: o.pincode, email: o.email, checkInTime: o.checkInTime, checkOutTime: o.checkOutTime, reviewUrl: o.reviewUrl,
        discountLimitPct: String(o.discountLimitPct ?? 10), pettyCash: paiseToInput(o.pettyCashLimitPaise), target: paiseToInput(o.revenueTargetPaise || undefined),
        gstLow: String(o.roomGstLowPct), gstHigh: String(o.roomGstHighPct), gstThreshold: paiseToInput(o.roomGstThresholdPaise), cp: paiseToInput(o.mealCpPaise), map: paiseToInput(o.mealMapPaise), ap: paiseToInput(o.mealApPaise),
      });
    }
    if (s === 'outlets') setOuts([{ name: '', type: 'restaurant', share: false, target: '' }]);
    if (s === 'rooms') setPlan((x) => ({ ...x, typeId: x.typeId || rt?.roomTypes[0]?.id || '' }));
    setSheet(s);
  };
  const saveProfile = async () => {
    if (!p) return;
    const ok = await run(() => api.patch('/v1/org', {
      legalName: p.legalName, address: p.address, state: p.state, pincode: p.pincode, email: p.email, checkInTime: p.checkInTime, checkOutTime: p.checkOutTime, reviewUrl: p.reviewUrl,
      discountLimitPct: Number(p.discountLimitPct) || 0, pettyCashLimitPaise: rupeesToPaise(p.pettyCash) ?? 0, revenueTargetPaise: rupeesToPaise(p.target) ?? 0,
      roomGstLowPct: Number(p.gstLow), roomGstHighPct: Number(p.gstHigh), roomGstThresholdPaise: rupeesToPaise(p.gstThreshold), mealCpPaise: rupeesToPaise(p.cp) ?? 0, mealMapPaise: rupeesToPaise(p.map) ?? 0, mealApPaise: rupeesToPaise(p.ap) ?? 0,
    }), 'Saved');
    if (ok) {
      await run(() => api.post('/v1/org/setup', { step: 'profile', done: true }));
      after();
      setSheet(null);
    }
  };
  const kitchenOf = (t: string) => (ol?.outlets ?? []).find((o) => o.active && o.type !== t && (STOCK_OUTLETS as readonly string[]).includes(o.type) && !o.sharesWith);
  const saveOutlets = async () => {
    const list = outs.filter((o) => o.name.trim().length >= 2);
    if (!list.length) return;
    // "Shares kitchen & store" points at the first stock-keeping outlet (existing, or #index in this batch).
    const firstNew = list.findIndex((o) => !o.share && (STOCK_OUTLETS as readonly string[]).includes(o.type));
    const body = list.map((o) => ({ name: o.name.trim(), type: o.type, monthlyTargetPaise: rupeesToPaise(o.target) ?? 0, sharesWith: o.share ? kitchenOf(o.type)?.id ?? (firstNew >= 0 ? `#${firstNew}` : null) : null }));
    if (await run(() => api.post('/v1/org/outlets', { outlets: body }), `${list.length} outlet${list.length > 1 ? 's' : ''} added`)) {
      after();
      invalidate('/v1/org/outlets', '/v1/stock');
      setSheet(null);
    }
  };
  const saveType = async () => {
    const ok = await run(() => api.post('/v1/hotel/room-types', { name: type.name, beds: type.beds, maxAdults: Number(type.maxAdults) || 2, baseRatePaise: rupeesToPaise(type.base), weekendRatePaise: rupeesToPaise(type.weekend) ?? null, extraBedPaise: rupeesToPaise(type.extraBed) ?? 0 }), `${type.name} added`);
    if (ok) {
      after();
      setType({ name: '', beds: 'King bed', base: '', weekend: '', extraBed: '', maxAdults: '2' });
    }
  };
  const from = Number(plan.fromFloor) || 0;
  const nFloors = Math.min(60, Number(plan.floors) || 0);
  const per = Math.min(99, Number(plan.perFloor) || 0);
  const preview = nFloors && per ? `${from}${String(1).padStart(2, '0')}–${from}${String(per).padStart(2, '0')} … ${from + nFloors - 1}${String(per).padStart(2, '0')}` : '';
  const saveFloors = async () => {
    const floors = Array.from({ length: nFloors }, (_, i) => {
      const f = from + i;
      return { floor: String(f === 0 ? 'G' : f), rooms: Array.from({ length: per }, (_, k) => ({ number: `${f}${String(k + 1).padStart(2, '0')}`, roomTypeId: plan.typeId })) };
    });
    const r = await run(() => api.post<{ added: number; skipped: string[] }>('/v1/hotel/floors', { floors }));
    if (r) {
      after();
      setSheet(null);
      toast({ message: `${r.added} rooms added${r.skipped.length ? ` · ${r.skipped.length} already existed` : ''}` });
    }
  };

  if (!data) return <Screen title="Set up your property"><Pending error={error} onRetry={refresh} shape={['ring', 'list']} /></Screen>;
  const done = new Map(data.setup.steps.map((s) => [s.step, s.done]));
  return (
    <Screen title="Set up your property" subtitle="Do the steps in any order" onRefresh={refresh} refreshing={refreshing}>
      <Card quiet>
        <View className="flex-row items-center gap-4">
          <Ring pct={data.setup.pct} size={72} label="set up" />
          <View className="flex-1">
            <AppText variant="title" weight="bold">{data.setup.pct === 100 ? 'All set!' : 'Getting there'}</AppText>
            <AppText variant="caption" tone="muted">{data.setup.steps.filter((s) => s.done).length} of {data.setup.steps.length} steps done</AppText>
          </View>
        </View>
      </Card>
      <Card>
        {STEPS.map((s, i) => {
          const ok = done.get(s.step) ?? false;
          return (
            <Animated.View key={s.step} entering={FadeInDown.delay(i * 40).duration(300)}>
              {i ? <Divider /> : null}
              <ListRow icon={ok ? 'check-circle' : s.icon} iconBg={ok ? color.successSoft : undefined} iconColor={ok ? color.success : undefined} title={`${i + 1}. ${s.title}`} subtitle={s.sub} onPress={() => openStep(s.step)} />
            </Animated.View>
          );
        })}
      </Card>
      {ol?.outlets.length ? (
        <Card tag="Your outlets">
          {ol.outlets.map((o) => (
            <ListRow key={o.id} icon={(OUTLET_ICON[o.type] ?? 'store-outline') as IconName} title={o.name} subtitle={`${OUTLET_LABEL[o.type] ?? o.type}${o.sharesWith ? ` · uses ${ol.outlets.find((x) => x.id === o.sharesWith)?.name ?? 'another'} kitchen & store` : (STOCK_OUTLETS as readonly string[]).includes(o.type) ? ' · own kitchen & store' : ''}${o.monthlyTargetPaise ? ` · target ${formatINR(o.monthlyTargetPaise)}` : ''}`} right={!o.active ? <Badge tone="grey" label="Closed" /> : undefined} />
          ))}
        </Card>
      ) : null}

      <Sheet visible={sheet === 'profile'} onClose={() => setSheet(null)} title="Property details">
        {p ? (
          <>
            <TextField label="Legal name (on bills)" value={p.legalName} onChangeText={(v) => setP({ ...p, legalName: v })} />
            <TextField label="Address" value={p.address} onChangeText={(v) => setP({ ...p, address: v })} multiline />
            <View className="flex-row gap-2">
              <View className="flex-1"><TextField label="State" value={p.state} onChangeText={(v) => setP({ ...p, state: v })} /></View>
              <View className="flex-1"><TextField label="PIN code" value={p.pincode} onChangeText={(v) => setP({ ...p, pincode: v })} keyboardType="number-pad" maxLength={6} error={fields.pincode} /></View>
            </View>
            <TextField label="Billing email" value={p.email} onChangeText={(v) => setP({ ...p, email: v })} keyboardType="email-address" autoCapitalize="none" error={fields.email} />
            <View className="flex-row gap-2">
              <View className="flex-1"><TextField label="Check-in time" value={p.checkInTime} onChangeText={(v) => setP({ ...p, checkInTime: v })} placeholder="12:00" error={fields.checkInTime} /></View>
              <View className="flex-1"><TextField label="Check-out time" value={p.checkOutTime} onChangeText={(v) => setP({ ...p, checkOutTime: v })} placeholder="11:00" error={fields.checkOutTime} /></View>
            </View>
            <AppText variant="label" weight="bold" className="mt-2">Room GST</AppText>
            <View className="flex-row gap-2">
              <View className="flex-1"><TextField label="Up to ₹ / night" prefix="₹" value={p.gstThreshold} onChangeText={(v) => setP({ ...p, gstThreshold: v })} keyboardType="decimal-pad" /></View>
              <View className="flex-1"><TextField label="GST %" value={p.gstLow} onChangeText={(v) => setP({ ...p, gstLow: v })} keyboardType="decimal-pad" /></View>
              <View className="flex-1"><TextField label="Above: GST %" value={p.gstHigh} onChangeText={(v) => setP({ ...p, gstHigh: v })} keyboardType="decimal-pad" /></View>
            </View>
            <AppText variant="label" weight="bold" className="mt-2">Meal plan price per guest per night</AppText>
            <View className="flex-row gap-2">
              <View className="flex-1"><TextField label="Breakfast (CP)" prefix="₹" value={p.cp} onChangeText={(v) => setP({ ...p, cp: v })} keyboardType="decimal-pad" /></View>
              <View className="flex-1"><TextField label="+1 meal (MAP)" prefix="₹" value={p.map} onChangeText={(v) => setP({ ...p, map: v })} keyboardType="decimal-pad" /></View>
              <View className="flex-1"><TextField label="All (AP)" prefix="₹" value={p.ap} onChangeText={(v) => setP({ ...p, ap: v })} keyboardType="decimal-pad" /></View>
            </View>
            <AppText variant="label" weight="bold" className="mt-2">Limits & targets</AppText>
            <View className="flex-row gap-2">
              <View className="flex-1"><TextField label="Discount without asking" value={p.discountLimitPct} onChangeText={(v) => setP({ ...p, discountLimitPct: v })} keyboardType="decimal-pad" hint="% — above this needs your approval" /></View>
              <View className="flex-1"><TextField label="Petty cash without asking" prefix="₹" value={p.pettyCash} onChangeText={(v) => setP({ ...p, pettyCash: v })} keyboardType="decimal-pad" /></View>
            </View>
            <TextField label="Monthly revenue target" prefix="₹" value={p.target} onChangeText={(v) => setP({ ...p, target: v })} keyboardType="decimal-pad" />
            <TextField label="Google review link (optional)" value={p.reviewUrl} onChangeText={(v) => setP({ ...p, reviewUrl: v })} autoCapitalize="none" hint="Happy guests (4–5★) are asked to review you here" error={fields.reviewUrl} />
            <BigButton icon="content-save-outline" label="Save" onPress={saveProfile} loading={busy} />
          </>
        ) : null}
      </Sheet>

      <Sheet visible={sheet === 'outlets'} onClose={() => setSheet(null)} title="Add outlets">
        <AppText variant="caption" tone="muted">Each outlet gets its own sales and target. Turn on “shares kitchen & store” when it uses another outlet's kitchen and stock (e.g. room service using the restaurant's kitchen).</AppText>
        {outs.map((o, i) => (
          <View key={i} className="gap-2 rounded-tile border border-border p-4">
            <ChipPicker options={OUTLET_TYPES.map((t) => ({ value: t, label: OUTLET_LABEL[t] ?? t }))} value={o.type} onChange={(v) => setOuts(outs.map((x, k) => (k === i ? { ...x, type: v, name: x.name || OUTLET_LABEL[v] || '' } : x)))} scroll />
            <View className="flex-row gap-2">
              <View className="flex-1"><TextField label="Name" value={o.name} onChangeText={(v) => setOuts(outs.map((x, k) => (k === i ? { ...x, name: v } : x)))} placeholder="Rooftop Cafe" /></View>
              <View className="flex-1"><TextField label="Monthly target" prefix="₹" value={o.target} onChangeText={(v) => setOuts(outs.map((x, k) => (k === i ? { ...x, target: v } : x)))} keyboardType="decimal-pad" /></View>
            </View>
            <SwitchRow title="Shares kitchen & store" subtitle={o.share ? `Uses ${kitchenOf(o.type)?.name ?? 'the first kitchen in this list'}` : 'Has its own kitchen and stock'} value={o.share} onChange={(v) => setOuts(outs.map((x, k) => (k === i ? { ...x, share: v } : x)))} />
          </View>
        ))}
        <PressScale onPress={() => setOuts([...outs, { name: '', type: 'cafe', share: false, target: '' }])} accessibilityRole="button" className="flex-row items-center justify-center gap-2 py-2">
          <Icon name="plus" size={20} color={color.primary} />
          <AppText weight="bold" tone="primary">Another outlet</AppText>
        </PressScale>
        <BigButton icon="content-save-outline" label="Save outlets" onPress={saveOutlets} loading={busy} disabled={!outs.some((o) => o.name.trim().length >= 2)} disabledReason="Give at least one a name" />
      </Sheet>

      <Sheet visible={sheet === 'room_types'} onClose={() => setSheet(null)} title="Room types & rates">
        {rt?.roomTypes.map((t) => <ListRow key={t.id} icon="bed-king-outline" title={`${t.name} · ${formatINR(t.baseRatePaise)}`} subtitle={`${t.beds}${t.weekendRatePaise ? ` · weekend ${formatINR(t.weekendRatePaise)}` : ''} · ${t.rooms} rooms`} />)}
        <Divider />
        <View className="flex-row gap-2">
          <View className="flex-1"><TextField label="Type name" value={type.name} onChangeText={(v) => setType({ ...type, name: v })} placeholder="Deluxe" error={fields.name} /></View>
          <View className="flex-1"><TextField label="Beds" value={type.beds} onChangeText={(v) => setType({ ...type, beds: v })} /></View>
        </View>
        <View className="flex-row gap-2">
          <View className="flex-1"><TextField label="Rate / night" prefix="₹" value={type.base} onChangeText={(v) => setType({ ...type, base: v })} keyboardType="decimal-pad" error={fields.baseRatePaise} /></View>
          <View className="flex-1"><TextField label="Fri & Sat rate" prefix="₹" value={type.weekend} onChangeText={(v) => setType({ ...type, weekend: v })} keyboardType="decimal-pad" /></View>
        </View>
        <View className="flex-row gap-2">
          <View className="flex-1"><TextField label="Extra bed" prefix="₹" value={type.extraBed} onChangeText={(v) => setType({ ...type, extraBed: v })} keyboardType="decimal-pad" /></View>
          <View className="flex-1"><TextField label="Max adults" value={type.maxAdults} onChangeText={(v) => setType({ ...type, maxAdults: v })} keyboardType="number-pad" /></View>
        </View>
        <BigButton icon="plus" label="Add room type" onPress={saveType} loading={busy} disabled={type.name.trim().length < 2 || !rupeesToPaise(type.base)} disabledReason="Name and rate needed" />
        {rt?.roomTypes.length ? <BigButton variant="soft" icon="arrow-right" label="Next: floors & rooms" onPress={() => openStep('rooms')} /> : null}
      </Sheet>

      <Sheet visible={sheet === 'rooms'} onClose={() => setSheet(null)} title="Floors & rooms">
        {!rt?.roomTypes.length ? (
          <BigButton icon="bed-king-outline" label="Add a room type first" onPress={() => openStep('room_types')} />
        ) : (
          <>
            <View className="flex-row gap-2">
              <View className="flex-1"><TextField label="First floor no." value={plan.fromFloor} onChangeText={(v) => setPlan({ ...plan, fromFloor: v })} keyboardType="number-pad" hint="0 means ground" /></View>
              <View className="flex-1"><TextField label="How many floors" value={plan.floors} onChangeText={(v) => setPlan({ ...plan, floors: v })} keyboardType="number-pad" /></View>
              <View className="flex-1"><TextField label="Rooms per floor" value={plan.perFloor} onChangeText={(v) => setPlan({ ...plan, perFloor: v })} keyboardType="number-pad" /></View>
            </View>
            <ChipPicker label="Room type (change single rooms later)" options={rt.roomTypes.map((t) => ({ value: t.id, label: t.name }))} value={plan.typeId} onChange={(v) => setPlan({ ...plan, typeId: v })} scroll />
            {preview ? (
              <View className="rounded-tile bg-primary-soft p-4">
                <AppText weight="bold">{nFloors * per} rooms</AppText>
                <AppText variant="caption" tone="muted">Numbers {preview}. Rooms that already exist are skipped.</AppText>
              </View>
            ) : null}
            <BigButton icon="floor-plan" label="Create rooms" onPress={saveFloors} loading={busy} disabled={!preview || !plan.typeId} disabledReason="Fill floors, rooms and type" />
          </>
        )}
      </Sheet>
      {data.setup.pct < 100 ? <AppText variant="caption" tone="muted" className="text-center">Steps tick themselves as you add things.</AppText> : null}
    </Screen>
  );
}
