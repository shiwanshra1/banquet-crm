import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { addDays, daysBetween, HOME_SITE_LABEL, HOME_SITES, todayIST, type HomeSite, type IsoDate } from '@atithi/shared';
import { AppText, BigButton, Card, ChipPicker, DateField, KeyValue, Pending, Screen, SwitchRow, TextField, useToast } from '@/components';
import { useTheme } from '@/theme';
import { api } from '@/lib/api';
import { useApi } from '@/lib/store';
import { formatINR, many, paiseToInput, rupeesToPaise } from '@/lib/format';
import { homesChanged, type Vacancy } from '@/lib/homes';
import { useSubmit } from '@/lib/useSubmit';
import type { LeadWithScore } from '@/lib/types';

/** Book a home by hand: a phone guest, or one from a site whose calendar is not joined. */
export default function Book() {
  useTheme();
  const toast = useToast();
  const p = useLocalSearchParams<{ roomId?: string; from?: string; leadId?: string }>();
  const start = p.from && p.from >= todayIST() ? (p.from as IsoDate) : todayIST();
  const [f, setF] = useState({ roomId: p.roomId, guestName: '', guestPhone: '', checkIn: start, checkOut: addDays(start, 1), guests: '2', rate: '', site: 'direct' as HomeSite, paid: false });
  const set = (x: Partial<typeof f>) => setF((o) => ({ ...o, ...x }));
  const nights = daysBetween(f.checkIn, f.checkOut);
  const { data: v, error, refresh } = useApi<Vacancy>(`/v1/homes/vacancy?from=${f.checkIn}&days=${Math.min(62, Math.max(1, nights))}`);
  const { data: lead } = useApi<{ lead: LeadWithScore }>(p.leadId ? `/v1/leads/${p.leadId}` : null);
  const { run, busy, fields } = useSubmit();
  const last = useRef<Vacancy | undefined>(undefined);
  if (v) last.current = v;
  const l = lead?.lead;
  useEffect(() => {
    if (!l) return;
    const d = l.eventDate && l.eventDate >= todayIST() ? (l.eventDate as IsoDate) : undefined;
    setF((o) => ({ ...o, guestName: l.name, guestPhone: l.phone, guests: l.guests ? String(l.guests) : o.guests, site: l.source === 'airbnb' ? 'airbnb' : l.source === 'booking_com' ? 'booking' : 'direct', ...(d ? { checkIn: d, checkOut: addDays(d, 1) } : {}) }));
  }, [l]);
  const list = v ?? last.current;
  if (!list) return <Screen title="New booking"><Pending error={error} onRetry={refresh} shape={['fields', 'chips', 'form']} /></Screen>;
  const u = list.units.find((x) => x.roomId === f.roomId);
  const rate = f.rate ? rupeesToPaise(f.rate) : u?.ratePaise;
  const busyNights = v ? u?.taken ?? [] : [];
  const save = async () => {
    const r = await run(() => api.post<{ id: string; warnings: string[] }>('/v1/homes/stays', { roomId: f.roomId, guestName: f.guestName, guestPhone: f.guestPhone.trim(), checkIn: f.checkIn, checkOut: f.checkOut, guests: Number(f.guests) || 1, ratePaise: rate, site: f.site, paidOnSite: f.paid && f.site !== 'direct', leadId: p.leadId }), 'Booked');
    if (!r) return;
    if (r.warnings[0]) toast({ message: r.warnings[0] });
    homesChanged();
    router.replace(`/homes/stay/${r.id}`);
  };
  return (
    <Screen title="New booking" footer={<BigButton icon="calendar-check" label="Book" onPress={save} loading={busy} disabled={!f.roomId || f.guestName.trim().length < 2 || nights < 1 || !!busyNights.length} disabledReason={busyNights.length ? 'Those nights are taken' : 'Choose a home and write the guest’s name'} testID="book-save" />}>
      <View className="flex-row gap-2">
        <View className="flex-1"><DateField label="Check in" value={f.checkIn} onChange={(d) => set({ checkIn: d, checkOut: f.checkOut <= d ? addDays(d, 1) : f.checkOut })} error={fields.checkIn} /></View>
        <View className="flex-1"><DateField label="Check out" value={f.checkOut} onChange={(d) => set({ checkOut: d })} error={fields.checkOut} /></View>
      </View>
      <ChipPicker label="Which home?" icon="home-outline" options={list.units.map((x) => ({ value: x.roomId, label: `${x.name}${v && x.taken.length ? ' (taken)' : ''}` }))} value={f.roomId} onChange={(id) => set({ roomId: id, rate: '' })} />
      {busyNights.length ? <AppText tone="danger">{`Taken by: ${busyNights[0]!.guestName}\nChoose other dates or another home.`}</AppText> : null}
      <ChipPicker label="Where did they book?" options={HOME_SITES.map((s) => ({ value: s, label: HOME_SITE_LABEL[s] }))} value={f.site} onChange={(site) => set({ site })} />
      <TextField label="Guest name" value={f.guestName} onChangeText={(guestName) => set({ guestName })} error={fields.guestName} testID="guest-name" />
      <TextField label="Mobile (optional)" value={f.guestPhone} onChangeText={(guestPhone) => set({ guestPhone })} keyboardType="phone-pad" error={fields.guestPhone} />
      <View className="flex-row gap-2">
        <View className="flex-1"><TextField label="How many guests" value={f.guests} onChangeText={(guests) => set({ guests })} keyboardType="number-pad" error={fields.guests} /></View>
        <View className="flex-1"><TextField label="Price per night" prefix="₹" value={f.rate || paiseToInput(u?.ratePaise)} onChangeText={(x) => set({ rate: x })} keyboardType="decimal-pad" error={fields.ratePaise} /></View>
      </View>
      {f.site === 'direct' ? null : <SwitchRow title="The site collected the money" subtitle="Then nobody asks the guest to pay for the stay again" value={f.paid} onChange={(paid) => set({ paid })} />}
      {u && rate ? <Card quiet><KeyValue k={many(nights, 'night')} v={formatINR(rate * nights)} bold /><AppText variant="caption" tone="muted">The cleaning fee of this home is added by itself.</AppText></Card> : null}
    </Screen>
  );
}
