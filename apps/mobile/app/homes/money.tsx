import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { todayIST, type IsoDate } from '@atithi/shared';
import { AppText, Bar, BigButton, Card, EmptyState, ErrorBanner, Icon, KeyValue, ListRow, Pending, PressScale, Screen, Sheet } from '@/components';
import { color, useTheme } from '@/theme';
import { api } from '@/lib/api';
import { useApi } from '@/lib/store';
import { dateLabel, formatINR, monthLabel } from '@/lib/format';
import { COST_LABEL, homesChanged } from '@/lib/homes';
import { useSubmit } from '@/lib/useSubmit';

interface Cost { id: string; home: string; kind: keyof typeof COST_LABEL; amountPaise: number; note: string; spentOn: string; by: string }
interface Sum { nights: number; possible: number; stayPaise: number; extraPaise: number; costPaise: number; profitPaise: number }
interface Money { month: string; homes: (Sum & { id: string; name: string; active: boolean })[]; totals: Sum; costs: Cost[] }
const step = (ym: string, n: number) => new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5)) - 1 + n, 1)).toISOString().slice(0, 7);

/** What each home earned, what it cost and what is left, month by month. */
export default function MoneyByHome() {
  useTheme();
  const [month, setMonth] = useState(todayIST().slice(0, 7));
  const { data: m, error, refresh, refreshing } = useApi<Money>(`/v1/homes/money?month=${month}`);
  const { run, busy } = useSubmit();
  const [open, setOpen] = useState<Cost | null>(null);
  const drop = async () => {
    if (open && (await run(() => api.del(`/v1/homes/costs/${open.id}`), 'Removed'))) { homesChanged(); setOpen(null); }
  };
  return (
    <Screen title="Money by home" onRefresh={refresh} refreshing={refreshing} footer={<BigButton icon="cash-minus" label="Write money spent" onPress={() => router.push('/homes/cost')} testID="add-cost" />}>
      <View className="flex-row items-center">
        <PressScale tick onPress={() => setMonth(step(month, -1))} accessibilityRole="button" accessibilityLabel="Month before" className="h-12 w-12 items-center justify-center rounded-chip bg-primary-soft"><Icon name="chevron-left" size={24} color={color.primary} /></PressScale>
        <AppText variant="title" weight="bold" className="flex-1 text-center">{monthLabel(Number(month.slice(0, 4)), Number(month.slice(5)))}</AppText>
        <PressScale tick onPress={() => setMonth(step(month, 1))} accessibilityRole="button" accessibilityLabel="Next month" className="h-12 w-12 items-center justify-center rounded-chip bg-primary-soft"><Icon name="chevron-right" size={24} color={color.primary} /></PressScale>
      </View>
      <ErrorBanner error={m ? error : null} onRetry={refresh} />
      {!m ? <Pending error={error} onRetry={refresh} shape={['total', 'cards']} /> : !m.homes.length ? <EmptyState icon="cash-multiple" title="Nothing here for this month" /> : (
        <>
          <Card quiet>
            <AppText variant="tag" tone="muted" caps>Left after costs</AppText>
            <AppText variant="display" weight="bold" tone={m.totals.profitPaise < 0 ? 'danger' : 'ink'} tabular>{formatINR(m.totals.profitPaise)}</AppText>
            <AppText variant="caption" tone="muted">{`Earned ${formatINR(m.totals.stayPaise + m.totals.extraPaise)} · Spent ${formatINR(m.totals.costPaise)}`}</AppText>
          </Card>
          {m.homes.map((h) => (
            <Card key={h.id} title={h.name} tag={h.active ? undefined : 'Removed'}>
              <Bar label="Nights booked" value={h.nights} max={Math.max(1, h.possible)} right={`${h.nights} / ${h.possible}`} />
              <KeyValue k="Stays" v={formatINR(h.stayPaise)} />
              <KeyValue k="Cleaning fee and food" v={formatINR(h.extraPaise)} />
              <KeyValue k="Spent" v={formatINR(h.costPaise)} tone="danger" />
              <KeyValue k="Left after costs" v={formatINR(h.profitPaise)} bold tone={h.profitPaise < 0 ? 'danger' : 'success'} />
            </Card>
          ))}
          {m.costs.length ? (
            <Card tag="Money spent">
              {m.costs.map((k) => <ListRow key={k.id} icon="cash-minus" iconBg={color.warningSoft} iconColor={color.warning} title={`${COST_LABEL[k.kind]} · ${k.home}`} subtitle={[dateLabel(k.spentOn as IsoDate), k.note, k.by].filter(Boolean).join(' · ')} right={<AppText weight="bold" tabular>{formatINR(k.amountPaise)}</AppText>} onPress={() => setOpen(k)} />)}
            </Card>
          ) : null}
          <AppText variant="caption" tone="muted">Amounts are before GST. A stay counts in the month of each night. Bookings read from a calendar show ₹0 until you add the amount.</AppText>
        </>
      )}
      <Sheet visible={!!open} onClose={() => setOpen(null)} title={open ? `${COST_LABEL[open.kind]} · ${open.home}` : ''}>
        {open ? <><KeyValue k="Amount" v={formatINR(open.amountPaise)} bold /><BigButton variant="danger" icon="delete-outline" label="Remove this cost" onPress={drop} loading={busy} /></> : null}
      </Sheet>
    </Screen>
  );
}
