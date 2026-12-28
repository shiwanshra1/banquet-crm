import { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { LEAD_STAGES } from '@atithi/shared';
import { AppText, BigButton, Card, ChipPicker, Divider, ErrorBanner, Icon, IconTile, KeyValue, ListRow, Pending, Screen, Sheet, StatusBadge, TextField, TierBadge } from '@/components';
import { color, useTheme } from '@/theme';
import { api } from '@/lib/api';
import { invalidate, useApi } from '@/lib/store';
import { dateLabel, EVENT_LABEL, formatINR, SLOT_LABEL, SOURCE_LABEL, STAGE_LABEL } from '@/lib/format';
import { callPhone, whatsApp } from '@/lib/links';
import { useSession } from '@/lib/session';
import { useSubmit } from '@/lib/useSubmit';
import type { LeadWithScore } from '@/lib/types';

const LOST = [
  { label: 'Price too high', icon: 'cash-remove' },
  { label: 'Date not available', icon: 'calendar-remove-outline' },
  { label: 'Chose another venue', icon: 'domain' },
  { label: 'Event cancelled', icon: 'cancel' },
  { label: 'No response', icon: 'phone-missed-outline' },
] as const;

/** One lead: score and why, quick contact, move through stages, turn into a booking. */
export default function LeadDetail() {
  useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error, refresh } = useApi<{ lead: LeadWithScore; bookings: { id: string; date: string; slot: string; status: string; title: string }[] }>(`/v1/leads/${id}`);
  const { run } = useSubmit();
  const [lostOpen, setLostOpen] = useState(false);
  const [reason, setReason] = useState('');
  const l = data?.lead;
  const homes = useSession().org?.venueType === 'airbnb';
  const book = () => router.push((homes ? `/homes/book?leadId=${id}` : `/booking/new?leadId=${id}`) as never);

  const setStage = async (stage: string, lostReason?: string) => {
    const ok = await run(() => api.patch(`/v1/leads/${id}`, { stage, lostReason }), `Moved to ${STAGE_LABEL[stage]}`);
    if (ok) {
      invalidate('/v1/leads', '/v1/dashboard');
      setLostOpen(false);
    }
  };
  const message = l
    ? `Namaste ${l.name.split(' ')[0]} ji, thank you for your enquiry${l.eventDate ? ` for ${dateLabel(l.eventDate, true)}` : ''}. ${homes ? 'How many nights would you like to stay?' : 'When can you visit to see the venue?'}`
    : '';

  return (
    <Screen title={l?.name ?? 'Lead'} subtitle={l ? `${EVENT_LABEL[l.eventType]} · ${SOURCE_LABEL[l.source]}` : undefined} onRefresh={refresh}>
      <ErrorBanner error={error} onRetry={refresh} />
      {!l ? <Pending error={error} onRetry={refresh} shape={['total', 'tiles4', 'kv', 'chips']} /> : null}
      {l ? (
        <>
          <Card quiet>
            <View className="flex-row items-center gap-2">
              <View className="flex-1">
                <AppText variant="tag" tone="muted" caps>Chance to book</AppText>
                <AppText variant="display" weight="bold">{l.score.score}%</AppText>
              </View>
              <TierBadge tier={l.score.tier} />
            </View>
            {l.score.reasons.map((r) => (
              <View key={r} className="flex-row items-center gap-2 py-1">
                <Icon name="circle-small" size={20} color={color.inkMuted} />
                <AppText variant="caption" tone="muted">{r}</AppText>
              </View>
            ))}
          </Card>
          <View className="flex-row gap-2">
            <IconTile icon="phone-outline" label="Call" onPress={() => callPhone(l.phone)} />
            <IconTile icon="whatsapp" label="WhatsApp" onPress={() => whatsApp(l.phone, message)} />
            <IconTile icon="history" label="History" onPress={() => router.push(`/customer/${l.phone}`)} />
            {l.stage !== 'won' && l.stage !== 'lost' ? <IconTile icon="calendar-plus" label="Book" onPress={book} /> : null}
          </View>
          <Card title="Details">
            <KeyValue k="Phone" v={`+91 ${l.phone}`} />
            <KeyValue k="Date" v={l.eventDate ? `${dateLabel(l.eventDate, true)}${l.dateFlexible ? ' (flexible)' : ''}` : 'Not fixed'} />
            {homes ? null : <KeyValue k="Slot" v={l.slot ? SLOT_LABEL[l.slot]! : '—'} />}
            <KeyValue k="Guests" v={l.guests ? String(l.guests) : '—'} />
            <KeyValue k="Budget" v={l.budgetPaise ? formatINR(l.budgetPaise) : '—'} />
            {l.firstResponseMinutes !== undefined ? <KeyValue k="First reply" v={l.firstResponseMinutes < 60 ? `${l.firstResponseMinutes} min` : `${Math.round(l.firstResponseMinutes / 60)} h`} /> : null}
            {l.notes ? (
              <>
                <Divider />
                <AppText variant="caption" tone="muted" className="pt-2">{l.notes}</AppText>
              </>
            ) : null}
          </Card>
          <Card title="Stage">
            <ChipPicker
              options={LEAD_STAGES.filter((s) => s !== 'won' && !(homes && (s === 'site_visit' || s === 'tasting' || s === 'hold'))).map((s) => ({ value: s, label: STAGE_LABEL[s]! }))}
              value={l.stage === 'won' ? undefined : l.stage}
              onChange={(s) => (s === 'lost' ? setLostOpen(true) : void setStage(s))}
            />
            {l.stage === 'lost' && l.lostReason ? <AppText variant="caption" tone="danger" className="mt-2">Lost: {l.lostReason}</AppText> : null}
          </Card>
          {data.bookings.length ? (
            <Card title="Bookings">
              {data.bookings.map((b) => (
                <ListRow key={b.id} icon="calendar-check" title={b.title} subtitle={`${dateLabel(b.date)} · ${SLOT_LABEL[b.slot]}`} right={<StatusBadge status={b.status} />} onPress={() => router.push(`/booking/${b.id}`)} />
              ))}
            </Card>
          ) : null}
          {l.stage !== 'won' && l.stage !== 'lost' ? (
            <BigButton icon="calendar-plus" label={homes ? 'Book a home' : 'Hold a date / book'} onPress={book} testID="book-lead" />
          ) : null}
        </>
      ) : null}
      <Sheet visible={lostOpen} onClose={() => setLostOpen(false)} title="Why was it lost?">
        <ChipPicker options={LOST.map((r) => ({ value: r.label as string, label: r.label, icon: r.icon }))} value={reason} onChange={setReason} />
        <TextField label="Or type a reason" value={LOST.some((r) => r.label === reason) ? '' : reason} onChangeText={setReason} />
        <BigButton variant="danger" icon="close-circle-outline" label="Mark as lost" onPress={() => void setStage('lost', reason || 'Not given')} />
      </Sheet>
    </Screen>
  );
}
