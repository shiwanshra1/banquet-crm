import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import Animated, { FadeIn } from 'react-native-reanimated';
import { EVENT_TYPES, HOME_LEAD_SOURCES, LEAD_SOURCES, SLOTS, type IsoDate } from '@atithi/shared';
import { AppText, BigButton, Card, ChipPicker, DateField, Icon, Screen, SwitchRow, TextField } from '@/components';
import { color, useTheme } from '@/theme';
import { api } from '@/lib/api';
import { invalidate } from '@/lib/store';
import { EVENT_LABEL, formatINR, rupeesToPaise, SLOT_LABEL, SOURCE_LABEL } from '@/lib/format';
import { useSession } from '@/lib/session';
import { useSubmit } from '@/lib/useSubmit';

type Src = (typeof LEAD_SOURCES)[number] | (typeof HOME_LEAD_SOURCES)[number];
type Ev = (typeof EVENT_TYPES)[number] | 'stay';
type Sl = (typeof SLOTS)[number];

/** New lead. Paste a WhatsApp / Instagram message and the form fills itself (parsed on the server, nothing saved until you tap Save). */
export default function NewLead() {
  useTheme();
  const { run, busy, fields } = useSubmit();
  // An Airbnb property takes stays, not events.
  const homes = useSession().org?.venueType === 'airbnb';
  const [paste, setPaste] = useState('');
  const [filled, setFilled] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [source, setSource] = useState<Src>(homes ? 'airbnb' : 'whatsapp');
  const [eventType, setEventType] = useState<Ev>(homes ? 'stay' : 'wedding');
  const [eventDate, setEventDate] = useState<IsoDate>();
  const [slot, setSlot] = useState<Sl>();
  const [guests, setGuests] = useState('');
  const [budget, setBudget] = useState('');
  const [flexible, setFlexible] = useState(false);
  const [notes, setNotes] = useState('');
  const [err, setErr] = useState<Record<string, string>>({});

  const parse = async () => {
    const r = await run(() => api.post<{ parsed: { name?: string; phone?: string; guests?: number; budgetPaise?: number; eventDate?: IsoDate; slot?: Sl; eventType?: Ev } }>('/v1/leads/parse', { text: paste }));
    if (!r) return;
    const p = r.parsed;
    const got: string[] = [];
    if (p.name) { setName(p.name); got.push('name'); }
    if (p.phone) { setPhone(p.phone); got.push('phone'); }
    if (p.guests) { setGuests(String(p.guests)); got.push('guests'); }
    if (p.budgetPaise) { setBudget(String(p.budgetPaise / 100)); got.push('budget'); }
    if (p.eventDate) { setEventDate(p.eventDate); got.push('date'); }
    if (p.slot && !homes) { setSlot(p.slot); got.push('slot'); }
    if (p.eventType && !homes) { setEventType(p.eventType); got.push('event'); }
    setNotes((n) => (n ? n : paste.slice(0, 1500)));
    setFilled(got);
  };

  const save = async () => {
    const e: Record<string, string> = {};
    if (name.trim().length < 2) e.name = 'Enter the client name';
    if (!/^[6-9]\d{9}$/.test(phone.replace(/\D/g, '').slice(-10))) e.phone = '10-digit mobile number';
    setErr(e);
    if (Object.keys(e).length) return;
    const r = await run(
      () =>
        api.post<{ id: string }>('/v1/leads', {
          name: name.trim(), phone: phone.replace(/\D/g, '').slice(-10), source, eventType, eventDate, slot,
          guests: guests ? Number(guests) : undefined, budgetPaise: rupeesToPaise(budget), dateFlexible: flexible, notes,
        }),
      'Lead saved',
    );
    if (r) {
      invalidate('/v1/leads', '/v1/dashboard');
      router.replace(`/lead/${r.id}`);
    }
  };

  return (
    <Screen title="New lead" footer={<BigButton icon="content-save-outline" label="Save lead" onPress={save} loading={busy} testID="save-lead" />}>
      <Card tag="Fastest way" title="Paste the enquiry" quiet>
        <View className="gap-2">
          <TextField label="WhatsApp / Instagram message" value={paste} onChangeText={setPaste} multiline placeholder={homes ? 'Hi, I am Priya Sharma 9876543210. Is the villa free on 14 Feb for 4 people?' : 'Hi, I am Priya Sharma 9876543210. Need hall for wedding on 14 Feb evening, around 400 guests, budget 6 lakh'} />
          <BigButton variant="soft" icon="auto-fix" label="Fill the form for me" onPress={parse} disabled={paste.trim().length < 5} disabledReason="Paste the message first" />
          {filled.length ? (
            <Animated.View entering={FadeIn} className="flex-row items-center gap-2">
              <Icon name="check-circle" size={20} color={color.success} />
              <AppText variant="caption" tone="success" className="flex-1">
                Filled: {filled.join(', ')}. Check and save.
              </AppText>
            </Animated.View>
          ) : null}
        </View>
      </Card>
      <TextField label="Client name" value={name} onChangeText={setName} error={err.name ?? fields.name} />
      <TextField label="Mobile number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" prefix="+91" maxLength={14} error={err.phone ?? fields.phone} />
      {homes ? null : <ChipPicker label="Event" options={EVENT_TYPES.map((v) => ({ value: v, label: EVENT_LABEL[v]! }))} value={eventType} onChange={setEventType} scroll />}
      <DateField label={homes ? 'Check-in date' : 'Event date'} value={eventDate} onChange={setEventDate} error={fields.eventDate} />
      {homes ? null : <ChipPicker label="Slot" options={SLOTS.map((v) => ({ value: v, label: SLOT_LABEL[v]! }))} value={slot} onChange={setSlot} />}
      <SwitchRow title="Date is flexible" subtitle="They can move the date if needed" value={flexible} onChange={setFlexible} />
      <View className="flex-row gap-2">
        <View className="flex-1">
          <TextField label="Guests" value={guests} onChangeText={setGuests} keyboardType="number-pad" error={fields.guests} />
        </View>
        <View className="flex-1">
          <TextField label="Budget" prefix="₹" value={budget} onChangeText={setBudget} keyboardType="decimal-pad" hint={rupeesToPaise(budget) ? formatINR(rupeesToPaise(budget)!) : undefined} />
        </View>
      </View>
      <ChipPicker label="Came from" options={(homes ? HOME_LEAD_SOURCES : LEAD_SOURCES).map((v) => ({ value: v as Src, label: SOURCE_LABEL[v]! }))} value={source} onChange={setSource} scroll />
      <TextField label="Notes" value={notes} onChangeText={setNotes} multiline />
    </Screen>
  );
}
