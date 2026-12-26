import { useState } from 'react';
import { View } from 'react-native';
import { AppText, Bar, Card, KeyValue, Pending, Screen, SectionHeader, Segmented, StatTile } from '@/components';
import { color, useTheme } from '@/theme';
import { useApi } from '@/lib/store';
import { formatINR, formatINRShort, monthLabel, SOURCE_LABEL, many } from '@/lib/format';
import type { MonthReport, SourceReport } from '@/lib/types';

const mLabel = (m: string) => monthLabel(Number(m.slice(0, 4)), Number(m.slice(5, 7)));
const pct = (n: number | null) => (n === null ? '—' : `${n}%`);

/** Owner reports: revenue mix, collections, hall and room occupancy, food cost and where good leads come from. */
export default function Reports() {
  useTheme();
  const [months, setMonths] = useState<'3' | '6' | '12'>('6');
  const { data, refresh, refreshing, error } = useApi<{ months: MonthReport[]; bySource: SourceReport[] }>(`/v1/reports?months=${months}`);
  if (!data) return <Screen title="Reports"><Pending error={error} onRetry={refresh} shape={['segments', 'stats', 'stats', 'heading', 'bars', 'heading', 'kv']} /></Screen>;
  const ms = data.months;
  const cur = ms[ms.length - 1]!;
  const prev = ms[ms.length - 2];
  const revenue = (m: MonthReport) => m.eventRevenuePaise + m.cafeSalesPaise + m.roomRevenuePaise;
  const max = Math.max(1, ...ms.map(revenue));
  const delta = prev && revenue(prev) ? Math.round(((revenue(cur) - revenue(prev)) / revenue(prev)) * 100) : null;
  return (
    <Screen title="Reports" subtitle="Before GST" onRefresh={refresh} refreshing={refreshing}>
      <Segmented options={[{ value: '3', label: '3 months' }, { value: '6', label: '6 months' }, { value: '12', label: '12 months' }]} value={months} onChange={setMonths} />
      <View className="flex-row gap-2">
        <StatTile icon="chart-line" tone="blue" label={`Revenue · ${mLabel(cur.month)}`} value={formatINRShort(revenue(cur))} sub={delta === null ? undefined : `${delta >= 0 ? '▲' : '▼'} ${Math.abs(delta)}% vs last month`} />
        <StatTile icon="cash-check" tone="green" label="Collected" value={formatINRShort(cur.collectedPaise)} sub={`${cur.events} events`} />
      </View>
      <View className="flex-row gap-2">
        <StatTile icon="door" tone="peach" label="Hall slots booked" value={pct(cur.hallOccupancyPct)} />
        <StatTile icon="food-variant" tone={cur.foodCostPct !== null && cur.foodCostPct > 35 ? 'danger' : 'green'} label="Food cost" value={pct(cur.foodCostPct)} sub={cur.wastagePaise ? `${formatINRShort(cur.wastagePaise)} wasted` : undefined} />
      </View>
      <SectionHeader n={1} title="Revenue by month" />
      <Card>
        <View className="gap-4">
          {ms.map((m) => (
            <View key={m.month} className="gap-1">
              <Bar label={mLabel(m.month)} value={revenue(m)} max={max} right={formatINRShort(revenue(m))} />
              <AppText variant="tag" tone="muted">
                Events {formatINRShort(m.eventRevenuePaise)}{m.cafeSalesPaise ? ` · Cafe ${formatINRShort(m.cafeSalesPaise)}` : ''}{m.roomRevenuePaise ? ` · Rooms ${formatINRShort(m.roomRevenuePaise)}` : ''}
              </AppText>
            </View>
          ))}
        </View>
      </Card>
      <SectionHeader n={2} title="This month in detail" />
      <Card>
        <KeyValue k="Event revenue" v={formatINR(cur.eventRevenuePaise)} />
        <KeyValue k="Cafe sales" v={`${formatINR(cur.cafeSalesPaise)} (${many(cur.cafeOrders, 'bill')})`} />
        <KeyValue k="Room revenue" v={formatINR(cur.roomRevenuePaise)} />
        <KeyValue k="Room occupancy" v={pct(cur.roomOccupancyPct)} />
        <KeyValue k="Kitchen issues" v={formatINR(cur.kitchenSpendPaise)} />
        <KeyValue k="Wastage" v={formatINR(cur.wastagePaise)} tone={cur.wastagePaise ? 'danger' : undefined} />
      </Card>
      <SectionHeader n={3} title="Where leads come from" />
      <Card>
        {data.bySource.length ? (
          <View className="gap-4">
            {data.bySource.map((s) => (
              <View key={s.source} className="gap-1">
                <Bar label={SOURCE_LABEL[s.source] ?? s.source} value={s.leads} max={Math.max(...data.bySource.map((x) => x.leads))} right={`${s.leads} leads · ${pct(s.conversionPct)} won`} tint={color.successFill} />
                {s.avgResponseMin !== null ? <AppText variant="tag" tone="muted">First reply in ~{s.avgResponseMin < 60 ? `${s.avgResponseMin} min` : `${Math.round(s.avgResponseMin / 60)} h`}</AppText> : null}
              </View>
            ))}
          </View>
        ) : (
          <AppText tone="muted">No leads in this period.</AppText>
        )}
      </Card>
    </Screen>
  );
}
