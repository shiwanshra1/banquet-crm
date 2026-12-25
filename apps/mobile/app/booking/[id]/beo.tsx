import { useEffect, useState } from 'react';
import { Share, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { AppText, BigButton, Card, KeyValue, Pending, Screen, TextField } from '@/components';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { invalidate, useApi } from '@/lib/store';
import { dateLabel, EVENT_LABEL, SLOT_LABEL } from '@/lib/format';
import { useSubmit } from '@/lib/useSubmit';
import type { BookingDetail, PackageOut } from '@/lib/types';

const DIET_LABEL: Record<string, string> = { veg: 'Veg', non_veg: 'Non-veg', jain: 'Jain', vegan: 'Vegan' };

/** Banquet Event Order (kitchen + floor sheet): no money on it, shareable to the staff WhatsApp group. */
export default function Beo() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { can } = useSession();
  const { data, error, refresh } = useApi<BookingDetail>(`/v1/bookings/${id}`);
  const { data: pk } = useApi<{ packages: PackageOut[] }>(can('inventory.view') ? '/v1/inventory/packages' : null);
  const { run, busy } = useSubmit();
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [notes, setNotes] = useState('');
  const b = data?.booking;
  useEffect(() => {
    if (!b) return;
    setStart(b.startTime ?? '');
    setEnd(b.endTime ?? '');
    setNotes(b.beoNotes);
  }, [b]);
  if (!b || !data) return <Screen title="Kitchen sheet"><Pending error={error} onRetry={refresh} shape={['detail', 'text', 'list']} /></Screen>;
  const menu = pk?.packages.find((p) => p.id === b.packageId);
  const plates = b.actualGuests ?? b.guests;
  const diet = Object.entries(data.guestSummary.byDiet).map(([k, v]) => `${DIET_LABEL[k] ?? k} ${v}`).join(' · ');
  const text = [
    `*EVENT SHEET — ${b.title}*`,
    `${dateLabel(b.date as never, true)} · ${SLOT_LABEL[b.slot]}${start ? ` · ${start}${end ? `–${end}` : ''}` : ''}`,
    `Hall: ${b.spaceName ?? ''}`,
    `Event: ${EVENT_LABEL[b.eventType] ?? b.eventType} · Plates: ${plates}`,
    diet ? `Guest food split: ${diet}` : '',
    data.package ? `Menu: ${data.package.name}` : '',
    menu ? `Raw material:\n${menu.lines.map((l) => `• ${l.name}: ${Number((l.qtyPerPlate * plates).toFixed(2))} ${l.unit}`).join('\n')}` : '',
    b.addons?.length ? `Add-ons: ${b.addons.map((a) => a.label).join(', ')}` : '',
    notes ? `Notes: ${notes}` : '',
  ].filter(Boolean).join('\n');

  const save = async () => {
    const ok = await run(() => api.patch(`/v1/bookings/${id}`, { startTime: start || undefined, endTime: end || undefined, beoNotes: notes }), 'Saved');
    if (ok) invalidate(`/v1/bookings/${id}`);
  };
  return (
    <Screen title="Kitchen sheet" subtitle={b.title} footer={<BigButton icon="whatsapp" label="Share with staff" onPress={() => void Share.share({ message: text })} />}>
      <Card tag={`${dateLabel(b.date as never, true)} · ${SLOT_LABEL[b.slot]}`} title={`${plates} plates`} quiet>
        <KeyValue k="Hall" v={b.spaceName ?? '—'} />
        <KeyValue k="Menu" v={data.package?.name ?? 'Not set'} />
        {diet ? <KeyValue k="Food split (guest list)" v={diet} /> : null}
      </Card>
      {menu ? (
        <Card title="Raw material for this event">
          {menu.lines.map((l) => (
            <KeyValue key={l.itemId} k={l.name} v={`${Number((l.qtyPerPlate * plates).toFixed(2))} ${l.unit}`} />
          ))}
        </Card>
      ) : null}
      {can('crm.manage') ? (
        <Card title="Timing & instructions">
          <View className="gap-2">
            <View className="flex-row gap-2">
              <View className="flex-1"><TextField label="Start (HH:MM)" value={start} onChangeText={setStart} placeholder="19:00" maxLength={5} /></View>
              <View className="flex-1"><TextField label="End (HH:MM)" value={end} onChangeText={setEnd} placeholder="23:30" maxLength={5} /></View>
            </View>
            <TextField label="Instructions for kitchen & floor" value={notes} onChangeText={setNotes} multiline placeholder="Live counters, no onion-garlic for 20 Jain guests, stage setup by 5 pm…" />
            <BigButton variant="secondary" icon="content-save-outline" label="Save" onPress={save} loading={busy} />
          </View>
        </Card>
      ) : notes ? (
        <Card title="Instructions"><AppText>{notes}</AppText></Card>
      ) : null}
    </Screen>
  );
}
