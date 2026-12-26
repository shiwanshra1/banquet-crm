import { useState } from 'react';
import { View } from 'react-native';
import { addDays, todayIST, type IsoDate } from '@atithi/shared';
import { AppText, Badge, BigButton, Card, DateField, Divider, Icon, KeyValue, ListRow, Pending, Screen, SlideToConfirm, StatTile, SwitchRow, TextField } from '@/components';
import { color, useTheme } from '@/theme';
import { api } from '@/lib/api';
import { invalidate, useApi } from '@/lib/store';
import { dateLabel, formatINR, rupeesToPaise, many } from '@/lib/format';
import { useSubmit } from '@/lib/useSubmit';
import { hhmm } from '@/lib/labels3';
import type { DaySummary } from '@/lib/types3';

interface Close { summary: DaySummary; closed: { by: string; at: string; cashCountedPaise?: number; note: string } | null; recent: { date: string; cashExpectedPaise: number; cashCountedPaise: number | null; closedAt: string }[] }

/** End of day: room numbers, outlet sales, cash expected vs counted, guests not arrived / not checked out. */
export default function NightAudit() {
  useTheme();
  const [date, setDate] = useState<IsoDate>(addDays(todayIST(), new Date(Date.now() + 330 * 60_000).getUTCHours() < 6 ? -1 : 0));
  const { data, error, refresh, refreshing } = useApi<Close>(`/v1/hotel/day-close?date=${date}`);
  const [cash, setCash] = useState('');
  const [note, setNote] = useState('');
  const [noShows, setNoShows] = useState(true);
  const { run } = useSubmit();
  const close = async () => {
    const r = await run(() => api.post(`/v1/hotel/day-close?date=${date}`, { cashCountedPaise: rupeesToPaise(cash), note, markNoShows: noShows }), 'Day closed');
    if (r) invalidate('/v1/hotel/day-close', '/v1/command', '/v1/rooms');
  };
  if (!data) return <Screen title="Close the day"><Pending error={error} onRetry={refresh} shape={['field', 'stats', 'rows', 'kv', 'form']} /></Screen>;
  const s = data.summary;
  const counted = rupeesToPaise(cash);
  const diff = counted !== undefined ? counted - s.cashExpectedPaise : undefined;
  return (
    <Screen title="Close the day" subtitle={`Close ${dateLabel(date)}`} onRefresh={refresh} refreshing={refreshing}
      footer={!data.closed ? <SlideToConfirm label="Slide to close the day" onConfirm={close} /> : undefined}
    >
      <DateField label="Day" value={date} onChange={setDate} allowPast />
      {data.closed ? (
        <Card quiet title="This day is closed">
          <AppText variant="caption" tone="muted">By {data.closed.by || 'someone'} at {hhmm(data.closed.at)}{data.closed.cashCountedPaise !== undefined ? ` · cash counted ${formatINR(data.closed.cashCountedPaise)}` : ''}</AppText>
          {data.closed.note ? <AppText className="mt-1">{data.closed.note}</AppText> : null}
        </Card>
      ) : null}
      <View className="flex-row gap-2">
        <StatTile icon="bed" label="Occupancy" value={`${s.rooms.occupancyPct}%`} sub={`${s.rooms.sold} of ${s.rooms.available} rooms`} />
        <StatTile icon="cash" tone="green" label="Room revenue" value={formatINR(s.rooms.revenuePaise)} sub={`ADR ${formatINR(s.rooms.adrPaise)} · RevPAR ${formatINR(s.rooms.revparPaise)}`} />
      </View>
      <Card tag="Sales by outlet">
        {s.outlets.length ? s.outlets.map((o) => <KeyValue key={o.outletId ?? o.name} k={`${o.name} (${many(o.bills, 'bill')})`} v={formatINR(o.salesPaise)} />) : <AppText tone="muted">No bills today.</AppText>}
      </Card>
      <Card tag="Money collected">
        <KeyValue k="Room bills" v={formatINR(s.collected.roomBillsPaise)} />
        <KeyValue k="Banquet payments" v={formatINR(s.collected.banquetPaise)} />
        <KeyValue k="Restaurant & cafe" v={formatINR(s.collected.fnbPaise)} />
        <KeyValue k="Petty cash spent" v={`− ${formatINR(s.pettyCashPaise)}`} />
        {s.supplierCashPaise ? <KeyValue k="Suppliers paid in cash" v={`− ${formatINR(s.supplierCashPaise)}`} /> : null}
        <Divider />
        <KeyValue k="Cash that should be in the drawer" v={formatINR(s.cashExpectedPaise)} bold />
      </Card>
      {!data.closed ? (
        <Card tag="Count the cash">
          <TextField label="Cash counted" prefix="₹" value={cash} onChangeText={setCash} keyboardType="decimal-pad" />
          {diff !== undefined ? (
            <View className={`mt-2 flex-row items-center gap-2 rounded-tile px-4 py-2 ${diff === 0 ? 'bg-success-soft' : 'bg-danger-soft'}`}>
              <Icon name={diff === 0 ? 'check-circle-outline' : 'alert-circle-outline'} size={20} color={diff === 0 ? color.success : color.danger} />
              <AppText variant="caption" weight="medium">{diff === 0 ? 'Matches exactly' : diff > 0 ? `${formatINR(diff)} extra` : `${formatINR(-diff)} short`}</AppText>
            </View>
          ) : null}
          <TextField label="Note (optional)" value={note} onChangeText={setNote} />
        </Card>
      ) : null}
      {s.pending.notArrived.length || s.pending.notCheckedOut.length ? (
        <Card tag="Loose ends">
          {s.pending.notArrived.map((g) => <ListRow key={g.id} icon="account-clock-outline" iconBg={color.warningSoft} iconColor={color.warning} title={`${g.room} · ${g.guestName}`} subtitle="Did not arrive" right={<Badge tone="sun" label="No-show?" />} />)}
          {s.pending.notCheckedOut.map((g) => <ListRow key={g.id} icon="logout-variant" iconBg={color.warningSoft} iconColor={color.warning} title={`${g.room} · ${g.guestName}`} subtitle="Was due to leave today" />)}
          {!data.closed && s.pending.notArrived.length ? <SwitchRow title="Mark guests who did not come as no-show" subtitle="Frees their rooms for tonight" value={noShows} onChange={setNoShows} /> : null}
        </Card>
      ) : null}
      {data.recent.length ? (
        <Card tag="Last days">
          {data.recent.map((r) => (
            <KeyValue key={r.date} k={dateLabel(r.date as IsoDate)} v={r.cashCountedPaise === null ? formatINR(r.cashExpectedPaise) : r.cashCountedPaise === r.cashExpectedPaise ? `${formatINR(r.cashCountedPaise)} ✓` : `${formatINR(r.cashCountedPaise)} (${r.cashCountedPaise > r.cashExpectedPaise ? '+' : '−'}${formatINR(Math.abs(r.cashCountedPaise - r.cashExpectedPaise))})`} />
          ))}
        </Card>
      ) : null}
      {data.closed ? <BigButton variant="soft" icon="calendar-arrow-right" label="Close the next day" onPress={() => setDate(addDays(date, 1))} /> : null}
    </Screen>
  );
}
