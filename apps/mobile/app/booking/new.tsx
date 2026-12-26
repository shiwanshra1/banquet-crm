import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { computeQuote, EVENT_TYPES, SLOTS, todayIST, type IsoDate } from '@atithi/shared';
import { AppText, BigButton, Card, ChipPicker, DateField, Divider, Icon, KeyValue, RollingNumber, Screen, Segmented, Sheet, Skeleton, SlideToConfirm, TextField } from '@/components';
import { color, useTheme } from '@/theme';
import { api, ApiFail } from '@/lib/api';
import { invalidate, useApi } from '@/lib/store';
import { EVENT_LABEL, formatINR, paiseToInput, rupeesToPaise, SLOT_LABEL } from '@/lib/format';
import { useSubmit } from '@/lib/useSubmit';
import type { LeadWithScore, OrgDetail, PackageOut, PriceInsight, Space } from '@/lib/types';

type Sl = (typeof SLOTS)[number];
type Ev = (typeof EVENT_TYPES)[number];

/** Hold or confirm a date. Live quote with GST; the server refuses double bookings (409 → shown here). */
export default function NewBooking() {
  useTheme();
  const p = useLocalSearchParams<{ date?: string; slot?: string; spaceId?: string; leadId?: string }>();
  const { data: sp } = useApi<{ spaces: Space[] }>('/v1/org/spaces');
  const { data: od } = useApi<{ org: OrgDetail }>('/v1/org');
  const { data: pk } = useApi<{ packages: PackageOut[] }>('/v1/inventory/packages');
  const { data: ld } = useApi<{ lead: LeadWithScore }>(p.leadId ? `/v1/leads/${p.leadId}` : null);
  const { run, fields } = useSubmit();
  const spaces = sp?.spaces ?? [];

  const [spaceId, setSpaceId] = useState<string | undefined>(p.spaceId);
  const [date, setDate] = useState<IsoDate | undefined>(p.date);
  const [slot, setSlot] = useState<Sl>((p.slot as Sl) ?? 'evening');
  const [status, setStatus] = useState<'hold' | 'confirmed'>('hold');
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [eventType, setEventType] = useState<Ev>('wedding');
  const [guests, setGuests] = useState('');
  const [plate, setPlate] = useState('');
  const [packageId, setPackageId] = useState<string>();
  const [addons, setAddons] = useState<{ label: string; amount: string }[]>([]);
  const [notes, setNotes] = useState('');
  const [done, setDone] = useState(false);
  const [clash, setClash] = useState<{ id: string; title: string; status: string } | null>(null);
  const [err, setErr] = useState<Record<string, string>>({});

  // Defaults: first hall, its plate rate; lead details when booking from a lead.
  useEffect(() => {
    if (!spaceId && spaces[0]) setSpaceId(spaces[0].id);
  }, [spaces, spaceId]);
  const space = spaces.find((s) => s.id === spaceId);
  useEffect(() => {
    if (space && !plate) setPlate(paiseToInput(space.basePlatePaise));
  }, [space, plate]);
  useEffect(() => {
    const l = ld?.lead;
    if (!l) return;
    setClientName(l.name);
    setClientPhone(l.phone);
    setEventType(l.eventType === 'stay' ? 'other' : l.eventType);
    if (l.eventDate) setDate((d) => d ?? l.eventDate);
    if (l.slot) setSlot(l.slot);
    if (l.guests) setGuests(String(l.guests));
    if (l.spaceId) setSpaceId(l.spaceId);
  }, [ld]);

  const { data: price } = useApi<PriceInsight>(date && spaceId ? `/v1/insights/price?date=${date}&spaceId=${spaceId}` : null);
  const gstPercent = od?.org.gstPercent ?? 18;
  const quote = useMemo(
    () => computeQuote({ guests: Number(guests) || 0, platePaise: rupeesToPaise(plate) ?? 0, rentPaise: space?.rentPaise ?? 0, addons: addons.map((a) => ({ label: a.label || 'Add-on', amountPaise: rupeesToPaise(a.amount) ?? 0 })), gstPercent }),
    [guests, plate, space, addons, gstPercent],
  );

  const validate = () => {
    const e: Record<string, string> = {};
    if (!spaceId) e.space = 'Pick a hall';
    if (!date) e.date = 'Pick a date';
    if (clientName.trim().length < 2) e.clientName = 'Enter the client name';
    if (!/^[6-9]\d{9}$/.test(clientPhone.replace(/\D/g, '').slice(-10))) e.clientPhone = '10-digit mobile number';
    if (!(Number(guests) > 0)) e.guests = 'How many guests?';
    else if (space && Number(guests) > space.capacityMax) e.guests = `${space.name} fits ${space.capacityMax}`;
    if (rupeesToPaise(plate) === undefined) e.plate = 'Plate rate';
    setErr(e);
    return !Object.keys(e).length;
  };

  const submit = async () => {
    if (!validate()) return;
    setClash(null);
    try {
      const r = await api.post<{ id: string }>('/v1/bookings', {
        leadId: p.leadId, spaceId, date, slot, status, title: `${EVENT_LABEL[eventType]} — ${clientName.trim()}`, clientName: clientName.trim(),
        clientPhone: clientPhone.replace(/\D/g, '').slice(-10), eventType, guests: Number(guests), platePaise: rupeesToPaise(plate) ?? 0, packageId,
        addons: addons.filter((a) => rupeesToPaise(a.amount)).map((a) => ({ label: a.label || 'Add-on', amountPaise: rupeesToPaise(a.amount)! })), gstPercent, notes,
      });
      setDone(true);
      invalidate('/v1/bookings', '/v1/dashboard', '/v1/leads', '/v1/inventory');
      setTimeout(() => router.replace(`/booking/${r.id}`), 700);
    } catch (e) {
      if (e instanceof ApiFail && e.code === 'slot_taken') setClash((e.details?.conflict as typeof clash) ?? { id: '', title: 'another booking', status: 'confirmed' });
      else await run(() => Promise.reject(e));
      throw e; // lets the slider spring back
    }
  };

  return (
    <Screen
      title={status === 'hold' ? 'Hold a date' : 'Confirm booking'}
      subtitle={date && space ? `${space.name} · ${SLOT_LABEL[slot]}` : undefined}
      footer={
        <>
          <View className="flex-row items-center justify-between">
            <AppText tone="muted">Total incl. GST</AppText>
            <RollingNumber value={formatINR(quote.total)} variant="title" weight="bold" lineHeight={30} />
          </View>
          <SlideToConfirm label={status === 'hold' ? 'Slide to hold date' : 'Slide to confirm'} onConfirm={submit} done={done} testID="slide-book" />
        </>
      }
    >
      <Segmented options={[{ value: 'hold', label: 'Soft hold', icon: 'timer-sand' }, { value: 'confirmed', label: 'Confirmed', icon: 'check-decagram' }]} value={status} onChange={setStatus} />
      {status === 'hold' ? <AppText variant="caption" tone="muted">A hold keeps the date for {od?.org.holdHours ?? 72} hours, then frees it automatically.</AppText> : null}
      {!sp ? <Skeleton shape={['chips']} /> : <ChipPicker label="Hall" options={spaces.map((s) => ({ value: s.id, label: `${s.name} · ${s.capacityMax}` }))} value={spaceId} onChange={setSpaceId} error={err.space} scroll />}
      <DateField label="Date" value={date} onChange={setDate} error={err.date ?? fields.date} />
      <ChipPicker label="Slot" options={SLOTS.map((v) => ({ value: v, label: SLOT_LABEL[v]!, icon: v === 'morning' ? 'weather-sunny' : v === 'evening' ? 'weather-night' : 'hours-24' }))} value={slot} onChange={setSlot} />
      <TextField label="Client name" value={clientName} onChangeText={setClientName} error={err.clientName ?? fields.clientName} />
      <TextField label="Client mobile" value={clientPhone} onChangeText={setClientPhone} keyboardType="phone-pad" prefix="+91" error={err.clientPhone ?? fields.clientPhone} />
      <ChipPicker label="Event" options={EVENT_TYPES.map((v) => ({ value: v, label: EVENT_LABEL[v]! }))} value={eventType} onChange={setEventType} scroll />
      <View className="flex-row gap-2">
        <View className="flex-1">
          <TextField label="Guests" value={guests} onChangeText={setGuests} keyboardType="number-pad" error={err.guests ?? fields.guests} />
        </View>
        <View className="flex-1">
          <TextField label="Per plate" prefix="₹" value={plate} onChangeText={setPlate} keyboardType="decimal-pad" error={err.plate ?? fields.platePaise} />
        </View>
      </View>
      {price && price.suggestedPlatePaise !== rupeesToPaise(plate) ? (
        <Card quiet>
          <View className="flex-row items-center gap-2">
            <Icon name="lightbulb-on-outline" size={24} color={color.success} />
            <View className="flex-1">
              <AppText weight="bold">Suggested {formatINR(price.suggestedPlatePaise)} per plate</AppText>
              <AppText variant="caption" tone="muted">{price.reasons.join(' · ')}</AppText>
            </View>
            <BigButton compact variant="soft" label="Use" onPress={() => setPlate(paiseToInput(price.suggestedPlatePaise))} />
          </View>
        </Card>
      ) : null}
      {pk?.packages.length ? (
        <ChipPicker
          label="Menu (for kitchen stock planning)"
          options={pk.packages.map((x) => ({ value: x.id, label: `${x.name} · ${formatINR(x.platePaise)}` }))}
          value={packageId}
          onChange={(v) => {
            setPackageId(v);
            const m = pk.packages.find((x) => x.id === v);
            if (m) setPlate(paiseToInput(m.platePaise));
          }}
          scroll
        />
      ) : null}
      <Card title="Add-ons" right={<BigButton compact variant="soft" icon="plus" label="Add" onPress={() => setAddons([...addons, { label: '', amount: '' }])} />}>
        {addons.length ? null : <AppText variant="caption" tone="muted">Decoration, DJ, mandap, rooms…</AppText>}
        {addons.map((a, i) => (
          <View key={i} className="flex-row items-end gap-2 py-1">
            <View className="flex-1">
              <TextField label="Item" value={a.label} onChangeText={(v) => setAddons(addons.map((x, j) => (j === i ? { ...x, label: v } : x)))} placeholder="Decoration" />
            </View>
            <View style={{ width: 120 }}>
              <TextField label="Amount" prefix="₹" value={a.amount} onChangeText={(v) => setAddons(addons.map((x, j) => (j === i ? { ...x, amount: v } : x)))} keyboardType="decimal-pad" />
            </View>
            <BigButton compact variant="soft" icon="close" label="Remove" onPress={() => setAddons(addons.filter((_, j) => j !== i))} />
          </View>
        ))}
      </Card>
      <Card title="Quote" quiet>
        <KeyValue k={`Food (${Number(guests) || 0} × ${formatINR(rupeesToPaise(plate) ?? 0)})`} v={formatINR(quote.plates)} />
        {quote.rent ? <KeyValue k="Hall rent" v={formatINR(quote.rent)} /> : null}
        {quote.addons ? <KeyValue k="Add-ons" v={formatINR(quote.addons)} /> : null}
        <KeyValue k={`CGST ${gstPercent / 2}%`} v={formatINR(quote.gst.cgst)} />
        <KeyValue k={`SGST ${gstPercent / 2}%`} v={formatINR(quote.gst.sgst)} />
        <Divider />
        <KeyValue k="Total" v={formatINR(quote.total)} bold />
        <AppText variant="caption" tone="muted" className="mt-1">
          Payment plan: 25% token today, 50% a week before, rest on the day.
        </AppText>
      </Card>
      <TextField label="Notes" value={notes} onChangeText={setNotes} multiline />
      <Sheet visible={!!clash} onClose={() => setClash(null)} title="This slot is taken">
        <View className="flex-row items-center gap-2 rounded-tile p-4" style={{ backgroundColor: color.dangerSoft }}>
          <Icon name="calendar-remove" size={28} color={color.danger} />
          <AppText className="flex-1">
            {space?.name} on {date} ({SLOT_LABEL[slot]}) already has <AppText weight="bold">{clash?.title}</AppText> ({clash?.status === 'hold' ? 'on hold' : 'confirmed'}).
          </AppText>
        </View>
        {clash?.id ? <BigButton variant="secondary" icon="eye-outline" label="Open that booking" onPress={() => router.push(`/booking/${clash.id}`)} /> : null}
        <BigButton icon="calendar-search" label="Pick another date or slot" onPress={() => setClash(null)} />
      </Sheet>
      {date && date < todayIST() ? <AppText tone="danger">This date is in the past.</AppText> : null}
    </Screen>
  );
}
