import { useState } from 'react';
import { View } from 'react-native';
import { todayIST } from '@atithi/shared';
import { AppText, AreaChart, Badge, Bar, BarChart, Card, Divider, KeyValue, Legend, Pending, PressScale, Screen, Segmented, StatTile } from '@/components';
import { chartSeries, color, useTheme } from '@/theme';
import { useApi } from '@/lib/store';
import { dateLabel, formatINR, formatINRShort, monthLabel } from '@/lib/format';
import { EXPENSE_LABEL } from '@/lib/labels3';
import type { Forecast } from '@/lib/types3';

interface Daily { series: { date: string; roomsPaise: number; fnbPaise: number; banquetPaise: number; roomsSold: number }[] }
interface Gst { month: string; heads: { head: string; rate: number; taxablePaise: number; cgst: number; sgst: number; total: number }[]; invoices: { invoiceNo: string | null; guest: string; date: string; b2b: boolean; gstin?: string; taxablePaise: number }[]; totals: { taxablePaise: number; cgstPaise: number; sgstPaise: number; gstPaise: number }; note: string }
interface Budget { month: string; revenue: { targetPaise: number; actualPaise: number; byStream: { rooms: number; fnb: number; banquet: number } }; outlets: { id: string; name: string; targetPaise: number; actualPaise: number }[]; spending: { category: string; paise: number }[] }

const shiftMonth = (m: string, by: number) => {
  const d = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};

/** Forecast & suggested rates, revenue trend, GST summary for the CA, budget vs actual. */
export default function Insights() {
  const [tab, setTab] = useState<'forecast' | 'trend' | 'gst' | 'budget'>('forecast');
  const [month, setMonth] = useState(todayIST().slice(0, 7));
  return (
    <Screen title="Forecast & reports">
      <Segmented options={[{ value: 'forecast', label: 'Forecast' }, { value: 'trend', label: 'Trend' }, { value: 'gst', label: 'GST' }, { value: 'budget', label: 'Budget' }]} value={tab} onChange={setTab} />
      {tab === 'gst' || tab === 'budget' ? (
        <View className="flex-row items-center justify-between">
          <PressScale onPress={() => setMonth(shiftMonth(month, -1))} accessibilityRole="button" accessibilityLabel="Previous month" className="px-4 py-2"><AppText weight="bold" tone="primary">‹ Prev</AppText></PressScale>
          <AppText variant="title" weight="bold">{monthLabel(Number(month.slice(0, 4)), Number(month.slice(5)))}</AppText>
          <PressScale onPress={() => month < todayIST().slice(0, 7) && setMonth(shiftMonth(month, 1))} accessibilityRole="button" accessibilityLabel="Next month" className="px-4 py-2"><AppText weight="bold" tone={month < todayIST().slice(0, 7) ? 'primary' : 'subtle'}>Next ›</AppText></PressScale>
        </View>
      ) : null}
      {tab === 'forecast' ? <ForecastTab /> : tab === 'trend' ? <TrendTab /> : tab === 'gst' ? <GstTab month={month} /> : <BudgetTab month={month} />}
    </Screen>
  );
}

function ForecastTab() {
  useTheme();
  const { data, error, refresh } = useApi<Forecast>('/v1/command/forecast');
  const [open, setOpen] = useState<string | null>(null);
  if (!data) return <Pending error={error} onRetry={refresh} shape={['chart', 'rows']} />;
  const n = data.nights;
  return (
    <>
      <Card tag="Next 14 nights" title="Expected occupancy">
        <AreaChart
          labels={n.map((x) => String(Number(x.date.slice(8))))}
          series={[{ name: 'Expected', values: n.map((x) => x.occupancyPct), color: color.action }, { name: 'Booked now', values: n.map((x) => (x.rooms ? Math.round((x.booked / x.rooms) * 100) : 0)), color: color.successFill }]}
          format={(v) => `${v}%`}
          estimateFrom={0}
        />
        <View className="mt-2"><Legend items={[{ label: 'Expected (estimate)', color: color.action }, { label: 'Already booked', color: color.successFill }]} /></View>
        <AppText variant="tag" tone="muted" className="mt-2">{data.historyNights >= 60 ? `Based on ${data.historyNights} past nights and what is booked.` : 'Not much history yet — the estimate gets better as you use the app.'} Not a promise.</AppText>
      </Card>
      <Card tag="Suggested rates" title="Tap a night to see why">
        {n.map((x, i) => (
          <View key={x.date}>
            {i ? <Divider /> : null}
            <PressScale onPress={() => setOpen(open === x.date ? null : x.date)} scale={0.98} accessibilityRole="button" className="py-2">
              <View className="flex-row items-center gap-2">
                <AppText weight="medium" className="flex-1">{dateLabel(x.date as never)}</AppText>
                {x.weekend ? <Badge tone="lavender" label="Weekend" /> : null}
                <Badge tone={x.occupancyPct >= 80 ? 'green' : x.occupancyPct >= 50 ? 'blue' : 'sun'} label={`${x.occupancyPct}%`} />
              </View>
              {x.rates.map((r) => (
                <AppText key={r.roomTypeId} variant="caption" tone="muted">
                  {r.name}: {formatINR(r.suggestedPaise)} {r.multiplier > 1 ? `↑ from ${formatINR(r.basePaise)}` : r.multiplier < 1 ? `↓ from ${formatINR(r.basePaise)}` : '(usual)'}
                </AppText>
              ))}
              {open === x.date ? <AppText variant="caption" className="mt-1">{[...x.reasons, ...(x.rates[0]?.reasons ?? [])].join(' · ') || 'Normal night.'}</AppText> : null}
            </PressScale>
          </View>
        ))}
      </Card>
    </>
  );
}

function TrendTab() {
  useTheme();
  const [days, setDays] = useState<'30' | '90'>('30');
  const { data, error, refresh } = useApi<Daily>(`/v1/command/daily?days=${days}`);
  if (!data) return <Pending error={error} onRetry={refresh} shape={['segments', 'stats', 'chart', 'chart']} />;
  const s = data.series;
  const tot = (d: Daily['series'][number]) => d.roomsPaise + d.fnbPaise + d.banquetPaise;
  const sum = s.reduce((a, d) => a + tot(d), 0);
  return (
    <>
      <Segmented options={[{ value: '30', label: '30 days' }, { value: '90', label: '90 days' }]} value={days} onChange={setDays} />
      <View className="flex-row gap-2">
        <StatTile icon="cash-multiple" tone="green" label={`Revenue, ${days} days`} value={formatINRShort(sum)} sub={`about ${formatINRShort(Math.round(sum / Math.max(1, s.length)))} a day`} />
        <StatTile icon="bed" label="Room nights sold" value={String(s.reduce((a, d) => a + d.roomsSold, 0))} />
      </View>
      <Card tag="Revenue by day">
        <AreaChart labels={s.map((d) => String(Number(d.date.slice(8))))} series={[{ name: 'Total', values: s.map(tot), color: color.action }, { name: 'Rooms', values: s.map((d) => d.roomsPaise), color: color.successFill }]} format={formatINRShort} />
      </Card>
      <Card tag="By stream">
        <BarChart labels={s.map((d) => String(Number(d.date.slice(8))))} stacks={[{ name: 'Rooms', values: s.map((d) => d.roomsPaise), color: color.action }, { name: 'Food', values: s.map((d) => d.fnbPaise), color: color.successFill }, { name: 'Banquet', values: s.map((d) => d.banquetPaise), color: chartSeries()[2]! }]} format={formatINRShort} highlightLast={false} />
        <View className="mt-2"><Legend items={[{ label: 'Rooms', color: color.action }, { label: 'Food & drink', color: color.successFill }, { label: 'Banquet', color: chartSeries()[2]! }]} /></View>
      </Card>
    </>
  );
}

function GstTab({ month }: { month: string }) {
  const { data, error, refresh } = useApi<Gst>(`/v1/command/gst?month=${month}`);
  if (!data) return <Pending error={error} onRetry={refresh} shape={['stats', 'kv', 'kv']} />;
  return (
    <>
      <View className="flex-row gap-2">
        <StatTile icon="receipt-text-outline" label="Taxable sales" value={formatINRShort(data.totals.taxablePaise)} />
        <StatTile icon="bank-outline" tone="peach" label="GST collected" value={formatINRShort(data.totals.gstPaise)} sub={`CGST ${formatINRShort(data.totals.cgstPaise)} · SGST ${formatINRShort(data.totals.sgstPaise)}`} />
      </View>
      <Card tag="By head and rate">
        {data.heads.length ? data.heads.map((h) => <KeyValue key={`${h.head}${h.rate}`} k={`${h.head} @ ${h.rate}%`} v={`${formatINR(h.taxablePaise)} → ${formatINR(h.total)}`} />) : <AppText tone="muted">No taxable sales this month.</AppText>}
      </Card>
      {data.invoices.length ? (
        <Card tag={`Room invoices (${data.invoices.length})`}>
          {data.invoices.slice(0, 50).map((i, k) => <KeyValue key={i.invoiceNo ?? k} k={`${i.invoiceNo ?? '—'} · ${i.guest}${i.b2b ? ' · B2B' : ''}`} v={formatINR(i.taxablePaise)} />)}
        </Card>
      ) : null}
      <AppText variant="caption" tone="muted">{data.note} Download the full sheet from Excel in / out.</AppText>
    </>
  );
}

function BudgetTab({ month }: { month: string }) {
  useTheme();
  const { data, error, refresh } = useApi<Budget>(`/v1/command/budget?month=${month}`);
  if (!data) return <Pending error={error} onRetry={refresh} shape={['bars', 'bars']} />;
  const r = data.revenue;
  const spent = data.spending.reduce((s, x) => s + x.paise, 0);
  return (
    <>
      <Card tag="Revenue" title={`${formatINR(r.actualPaise)}${r.targetPaise ? ` of ${formatINR(r.targetPaise)}` : ''}`}>
        {r.targetPaise ? <Bar label="Against target" value={r.actualPaise} max={r.targetPaise} right={`${Math.round((r.actualPaise / r.targetPaise) * 100)}%`} tint={r.actualPaise >= r.targetPaise ? color.successFill : color.action} /> : <AppText tone="muted">Set a monthly target in Set up property.</AppText>}
        <View className="mt-2 gap-1">
          <KeyValue k="Rooms" v={formatINR(r.byStream.rooms)} />
          <KeyValue k="Food & drink" v={formatINR(r.byStream.fnb)} />
          <KeyValue k="Banquet" v={formatINR(r.byStream.banquet)} />
        </View>
      </Card>
      {data.outlets.length ? (
        <Card tag="Outlets vs target">
          <View className="gap-2">
            {data.outlets.map((o) => <Bar key={o.id} label={o.name} value={o.actualPaise} max={Math.max(o.targetPaise, o.actualPaise, 1)} right={o.targetPaise ? `${formatINRShort(o.actualPaise)} / ${formatINRShort(o.targetPaise)}` : formatINRShort(o.actualPaise)} tint={o.targetPaise && o.actualPaise >= o.targetPaise ? color.successFill : color.action} />)}
          </View>
        </Card>
      ) : null}
      <Card tag="Spending (approved expenses)" title={formatINR(spent)}>
        <View className="gap-2">
          {data.spending.length ? data.spending.map((x) => <Bar key={x.category} label={EXPENSE_LABEL[x.category] ?? x.category} value={x.paise} max={Math.max(1, ...data.spending.map((y) => y.paise))} right={formatINR(x.paise)} tint="#F4A261" />) : <AppText tone="muted">No expenses this month.</AppText>}
        </View>
      </Card>
    </>
  );
}
