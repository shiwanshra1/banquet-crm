import { Linking, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { AppText, BigButton, Card, KeyValue, ListRow, Pending, Screen, StatusBadge } from '@/components';
import { useApi } from '@/lib/store';
import { dateLabel, EVENT_LABEL, formatINR, SLOT_LABEL, STAGE_LABEL } from '@/lib/format';
import type { StayOut } from '@/lib/types';

interface C360 {
  phone: string; name?: string;
  leads: { id: string; name: string; eventType: string; eventDate?: string; stage: string }[];
  bookings: { id: string; title: string; date: string; slot: string; status: string; guests: number }[];
  cafe: { visits: number; lastVisit?: string; spentPaise?: number };
  stays: StayOut[];
}

/** One guest across everything: enquiries, events, cafe visits and room stays. */
export default function Customer() {
  const { phone } = useLocalSearchParams<{ phone: string }>();
  const { data, error, refresh } = useApi<C360>(`/v1/customers/${phone}`);
  if (!data) return <Screen title="Guest"><Pending error={error} onRetry={refresh} shape={['detail', 'stats', 'list']} /></Screen>;
  return (
    <Screen title={data.name ?? `+91 ${data.phone}`} subtitle={data.name ? `+91 ${data.phone}` : undefined}>
      <View className="flex-row gap-2">
        <View className="flex-1"><BigButton variant="soft" icon="phone-outline" label="Call" onPress={() => void Linking.openURL(`tel:${data.phone}`)} /></View>
        <View className="flex-1"><BigButton variant="soft" icon="whatsapp" label="WhatsApp" onPress={() => void Linking.openURL(`https://wa.me/91${data.phone}`)} /></View>
      </View>
      <Card quiet>
        <KeyValue k="Events booked" v={String(data.bookings.length)} />
        <KeyValue k="Cafe visits" v={String(data.cafe.visits)} />
        {data.cafe.spentPaise !== undefined ? <KeyValue k="Cafe spend" v={formatINR(data.cafe.spentPaise)} /> : null}
        <KeyValue k="Room stays" v={String(data.stays.length)} />
      </Card>
      {data.bookings.length ? (
        <Card title="Events">
          {data.bookings.map((b) => <ListRow key={b.id} icon="calendar-star" title={b.title} subtitle={`${dateLabel(b.date)} · ${SLOT_LABEL[b.slot]} · ${b.guests} pax`} right={<StatusBadge status={b.status} />} onPress={() => router.push(`/booking/${b.id}`)} />)}
        </Card>
      ) : null}
      {data.leads.length ? (
        <Card title="Enquiries">
          {data.leads.map((l) => <ListRow key={l.id} icon="account-search-outline" title={`${EVENT_LABEL[l.eventType] ?? l.eventType}${l.eventDate ? ` · ${dateLabel(l.eventDate)}` : ''}`} subtitle={STAGE_LABEL[l.stage]} onPress={() => router.push(`/lead/${l.id}`)} />)}
        </Card>
      ) : null}
      {data.stays.length ? (
        <Card title="Stays">
          {data.stays.map((s) => <ListRow key={s.id} icon="bed-outline" title={`Room ${s.roomNumber}`} subtitle={`${dateLabel(s.checkIn)} → ${dateLabel(s.checkOut)} · ${s.status}`} />)}
        </Card>
      ) : null}
      {!data.bookings.length && !data.leads.length && !data.stays.length && !data.cafe.visits ? <AppText tone="muted">Nothing on record for this number yet.</AppText> : null}
    </Screen>
  );
}
