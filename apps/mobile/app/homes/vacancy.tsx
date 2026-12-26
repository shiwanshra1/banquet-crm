import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { addDays, todayIST, type IsoDate } from '@atithi/shared';
import { AppText, Card, DateField, EmptyState, ErrorBanner, ListRow, Pending, PressScale, Screen, Segmented } from '@/components';
import { color, useTheme } from '@/theme';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/store';
import { dateLabel, formatINR, many } from '@/lib/format';
import type { Vacancy } from '@/lib/homes';

const CELL = 48;
const NAME = 112;

/** Which homes are free, and on which nights. */
export default function FreeNights() {
  useTheme();
  const { can } = useSession();
  const boss = can('org.manage');
  const [from, setFrom] = useState<IsoDate>(todayIST());
  const [days, setDays] = useState<'14' | '30' | '60'>('14');
  const { data: v, error, refresh, refreshing } = useApi<Vacancy>(`/v1/homes/vacancy?from=${from}&days=${days}`);
  const total = v?.units.length ?? 0;
  const book = (roomId: string, d: string) => router.push(`/homes/book?roomId=${roomId}&from=${d}`);
  /** First run of free nights, in words. */
  const next = (u: Vacancy['units'][number]) => {
    const taken = new Set(u.taken.map((t) => t.night));
    const a = v!.dates.findIndex((d) => !taken.has(d));
    if (a < 0) return 'Full on these dates';
    let b = a;
    while (b + 1 < v!.dates.length && !taken.has(v!.dates[b + 1]!)) b += 1;
    return `Free from: ${dateLabel(v!.dates[a] as IsoDate)} · ${many(b - a + 1, 'night')}`;
  };
  return (
    <Screen title="Free nights" onRefresh={refresh} refreshing={refreshing}>
      <Segmented options={[{ value: '14', label: '14 days' }, { value: '30', label: '30 days' }, { value: '60', label: '60 days' }]} value={days} onChange={setDays} />
      <DateField label="Starting from" value={from} onChange={setFrom} allowPast />
      <ErrorBanner error={v ? error : null} onRetry={refresh} />
      {!v ? <Pending error={error} onRetry={refresh} shape={['nights', 'list']} /> : !total ? <EmptyState icon="home-outline" title="No homes yet" /> : (
        <>
          <Card>
            <View className="flex-row">
              <View>
                <View style={{ height: 40 }} />
                {v.units.map((u) => <View key={u.roomId} style={{ width: NAME, height: CELL }} className="justify-center pr-2"><AppText variant="caption" weight="bold" numberOfLines={2}>{u.name}</AppText></View>)}
                <View style={{ width: NAME, height: 40 }} className="justify-center"><AppText variant="caption" tone="muted">Free homes</AppText></View>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View>
                  <View className="flex-row" style={{ height: 40 }}>
                    {v.dates.map((d) => <View key={d} style={{ width: CELL }} className="items-center justify-center"><AppText variant="tag" tone={d === v.from ? 'primary' : 'muted'}>{dateLabel(d as IsoDate)}</AppText></View>)}
                  </View>
                  {v.units.map((u) => (
                    <View key={u.roomId} className="flex-row" style={{ height: CELL }}>
                      {v.dates.map((d) => {
                        const t = u.taken.find((x) => x.night === d);
                        return (
                          <PressScale key={d} scale={0.9} accessibilityRole="button" accessibilityLabel={`${u.name} ${dateLabel(d as IsoDate)}: ${t ? t.guestName : 'Free'}`} disabled={!t && (!boss || d < todayIST())} onPress={() => (t ? router.push(`/homes/stay/${t.stayId}`) : book(u.roomId, d))}
                            style={{ width: CELL - 4, height: CELL - 6, margin: 2, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: t ? (t.status === 'in' ? color.successFill : color.action) : color.surfaceMuted }}>
                            {t ? <AppText variant="tag" weight="bold" tone="inverse">{t.guestName.slice(0, 1).toUpperCase()}</AppText> : null}
                          </PressScale>
                        );
                      })}
                    </View>
                  ))}
                  <View className="flex-row" style={{ height: 40 }}>
                    {v.free.map((f) => <View key={f.date} style={{ width: CELL }} className="items-center justify-center"><AppText variant="caption" weight="bold" tone={f.homes ? 'success' : 'danger'}>{String(f.homes)}</AppText></View>)}
                  </View>
                </View>
              </ScrollView>
            </View>
            <View className="mt-2 flex-row flex-wrap gap-x-4 gap-y-1">
              <AppText variant="caption" tone="muted"><AppText style={{ color: color.action }}>■</AppText> Booked</AppText>
              <AppText variant="caption" tone="muted"><AppText style={{ color: color.successFill }}>■</AppText> Guest staying</AppText>
              {boss ? <AppText variant="caption" tone="muted">Tap a free square to book</AppText> : null}
            </View>
          </Card>
          <Card tag="When each home is free">
            {[...v.units].sort((a, b) => b.freeNights - a.freeNights).map((u) => (
              <ListRow key={u.roomId} icon={u.closed ? 'wrench-outline' : 'home-outline'} iconBg={u.freeNights ? color.successSoft : color.dangerSoft} iconColor={u.freeNights ? color.success : color.danger} title={u.name} subtitle={`${u.closed ? 'Closed for repair · ' : ''}${next(u)}`}
                right={<AppText variant="caption" tone="muted">{u.ratePaise ? formatINR(u.ratePaise) : `Sleeps ${u.sleeps}`}</AppText>} onPress={boss ? () => book(u.roomId, v.dates.find((d) => d >= todayIST() && !u.taken.some((t) => t.night === d)) ?? addDays(from, 1)) : undefined} />
            ))}
          </Card>
        </>
      )}
    </Screen>
  );
}
