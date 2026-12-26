import { useState } from 'react';
import { View } from 'react-native';
import { addDays, todayIST } from '@atithi/shared';
import { AppText, Bar, Card, Donut, ErrorBanner, Heatmap, KeyValue, Pending, Ring, Screen, SectionHeader, Segmented, StatTile } from '@/components';
import { color, useTheme } from '@/theme';
import { useApi } from '@/lib/store';
import { dateLabel } from '@/lib/format';
import { CHANNEL_LABEL, OUTCOME_LABEL, PURPOSE_LABEL } from '@/lib/labels3';
import type { EnquiryStats } from '@/lib/types3';

/** Where enquiries come from, what converts, what is lost and when the phone rings. */
export default function EnquiryStatsScreen() {
  useTheme();
  const [range, setRange] = useState<'7' | '30' | '90'>('30');
  const today = todayIST();
  const { data: s, error, refresh, refreshing } = useApi<EnquiryStats>(`/v1/enquiries/stats?from=${addDays(today, -(Number(range) - 1))}&to=${today}`);
  return (
    <Screen title="Enquiry stats" subtitle={s ? `${dateLabel(s.from)} – ${dateLabel(s.to)}` : undefined} onRefresh={refresh} refreshing={refreshing}>
      <Segmented options={[{ value: '7', label: '7 days' }, { value: '30', label: '30 days' }, { value: '90', label: '90 days' }]} value={range} onChange={setRange} />
      <ErrorBanner error={s ? error : null} onRetry={refresh} />
      {!s ? <Pending error={error} onRetry={refresh} shape={['stats', 'bars', 'donut', 'kv']} /> : (
        <>
          <View className="flex-row gap-2">
            <StatTile icon="phone-in-talk-outline" label="Enquiries" value={String(s.total)} sub={`${s.salesEnquiries} were sales`} />
            <StatTile icon="trophy-outline" tone="green" label="Booked" value={String(s.booked)} sub={`${s.conversionPct}% converted`} />
          </View>
          <Card tag="Conversion" title="What turns into business">
            <View className="gap-2">
              {s.byPurpose.filter((p) => p.n).map((p) => (
                <Bar key={p.purpose} label={PURPOSE_LABEL[p.purpose] ?? p.purpose} value={p.booked} max={Math.max(1, p.n)} right={`${p.booked} of ${p.n} · ${p.conversionPct}%`} tint={p.conversionPct >= 40 ? color.successFill : color.action} />
              ))}
            </View>
          </Card>
          <Card tag="Channels" title="Where they come from">
            <Donut parts={s.byChannel.slice(0, 6).map((c) => ({ label: CHANNEL_LABEL[c.key] ?? c.key, value: c.n }))} center={String(s.total)} sub="total" />
          </Card>
          <SectionHeader title="Lost business" />
          <Card>
            <KeyValue k="Turned away — no rooms/date" v={String(s.lostDemand.count)} bold tone={s.lostDemand.count ? 'danger' : 'muted'} />
            {s.lostDemand.roomNights ? <KeyValue k="Room nights asked for" v={String(s.lostDemand.roomNights)} /> : null}
            <KeyValue k="Said too expensive" v={String(s.lostReasons.tooExpensive)} />
            {s.lostDemand.topDates.length ? <AppText variant="caption" tone="muted" className="mt-2">Busiest wanted dates: {s.lostDemand.topDates.map((d) => `${dateLabel(d.date)} (${d.n})`).join(', ')}</AppText> : null}
            {s.lostReasons.competitorNotes.length ? <AppText variant="caption" tone="muted" className="mt-1">Went elsewhere: {s.lostReasons.competitorNotes.slice(0, 6).join(', ')}</AppText> : null}
          </Card>
          <Card tag="Busy hours" title="When enquiries come in">
            <Heatmap grid={s.heatmap} />
            <AppText variant="caption" tone="muted" className="mt-1">Darker means more enquiries. Keep your best person on the phone then.</AppText>
          </Card>
          <Card tag="Follow-ups" title="Called back on time?">
            <View className="flex-row items-center gap-4">
              <Ring pct={s.followUps.onTimePct} size={70} color={s.followUps.onTimePct >= 80 ? color.successFill : color.warningFill} label="on time" />
              <View className="flex-1">
                <KeyValue k="Follow-ups" v={String(s.followUps.total)} />
                <KeyValue k="On time" v={String(s.followUps.onTime)} tone="success" />
                <KeyValue k="Overdue now" v={String(s.followUps.overdue)} tone={s.followUps.overdue ? 'danger' : 'muted'} />
              </View>
            </View>
          </Card>
          {s.people.length ? (
            <Card tag="Team" title="Who logged and booked">
              <View className="gap-2">
                {s.people.map((p) => <Bar key={p.name} label={p.name} value={p.n} max={Math.max(...s.people.map((x) => x.n), 1)} right={`${p.n} logged · ${p.booked} booked`} />)}
              </View>
            </Card>
          ) : null}
          <Card tag="Results" title="All outcomes">
            {s.byOutcome.map((o) => <KeyValue key={o.key} k={OUTCOME_LABEL[o.key] ?? o.key} v={String(o.n)} />)}
          </Card>
        </>
      )}
    </Screen>
  );
}
