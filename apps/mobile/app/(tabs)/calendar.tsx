import { useMemo, useState } from 'react';
import { ScrollView, View, RefreshControl } from 'react-native';
import { router } from 'expo-router';
import { optionIcon } from '@/components/optionIcons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { monthDays, slotParts, todayIST, type IsoDate } from '@atithi/shared';
import { AppText, BigButton, Card, ChipPicker, ErrorBanner, ListRow, MonthGrid, Segmented, Skeleton, StatusBadge } from '@/components';
import { color, statusColor, useTheme } from '@/theme';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/store';
import { dateLabel, formatINRShort, SLOT_LABEL, timeLeft } from '@/lib/format';
import type { Booking, Space } from '@/lib/types';

/** Month view with morning/evening marks per day; tap a day to see slots per hall and book a free one. */
export default function Calendar() {
  useTheme();
  const insets = useSafeAreaInsets();
  const { can } = useSession();
  const today = todayIST();
  const [ym, setYm] = useState<[number, number]>([Number(today.slice(0, 4)), Number(today.slice(5, 7))]);
  const [day, setDay] = useState<IsoDate>(today);
  const days = monthDays(ym[0], ym[1]);
  const { data, error, refreshing, refresh } = useApi<{ bookings: Booking[] }>(`/v1/bookings?from=${days[0]}&to=${days[days.length - 1]}`);
  const { data: sp } = useApi<{ spaces: Space[] }>('/v1/org/spaces');
  const spaces = sp?.spaces ?? [];
  const [spaceId, setSpaceId] = useState<string>('all');

  const shown = (data?.bookings ?? []).filter((b) => spaceId === 'all' || b.spaceId === spaceId);
  const marks = useMemo(() => {
    const m: Record<string, [string | undefined, string | undefined]> = {};
    for (const b of shown) {
      const c = statusColor(b.status).fg;
      const cur = m[b.date] ?? [undefined, undefined];
      for (const p of slotParts(b.slot as 'morning')) {
        // Two halls on one day: the confirmed one wins, so a hold never hides a sure booking.
        const i = p === 'morning' ? 0 : 1;
        if (!cur[i] || b.status === 'confirmed') cur[i] = c;
      }
      m[b.date] = cur;
    }
    return m;
  }, [shown]);

  const ofDay = shown.filter((b) => b.date === day);
  const forSpaces = spaceId === 'all' ? spaces : spaces.filter((s) => s.id === spaceId);
  return (
    <ScrollView className="flex-1 bg-background" contentContainerStyle={{ paddingTop: insets.top + 8, padding: 16, gap: 16, paddingBottom: 140 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[color.primaryFill]} />}>
      <AppText variant="headline" weight="bold">
        Calendar
      </AppText>
      <ErrorBanner error={error} onRetry={refresh} />
      {spaces.length > 3 ? <ChipPicker label="Hall" options={[{ value: 'all', label: 'All', icon: 'home-city-outline' as const }, ...spaces.map((s) => ({ value: s.id, label: s.name, icon: optionIcon(s.type) ?? ('domain' as const) }))]} value={spaceId} onChange={setSpaceId} scroll /> : spaces.length > 1 ? <Segmented options={[{ value: 'all', label: 'All' }, ...spaces.map((s) => ({ value: s.id, label: s.name }))]} value={spaceId} onChange={setSpaceId} /> : null}
      <Card>
        <MonthGrid year={ym[0]} month={ym[1]} selected={day} onSelect={setDay} onMonth={(y, m) => setYm([y, m])} marks={marks} />
        <View className="mt-2 flex-row flex-wrap gap-2">
          {(['confirmed', 'hold'] as const).map((s) => (
            <View key={s} className="flex-row items-center gap-1">
              <View className="h-2 w-4 rounded-chip" style={{ backgroundColor: statusColor(s).fg }} />
              <AppText variant="caption" tone="muted">{s === 'hold' ? 'On hold' : 'Confirmed'}</AppText>
            </View>
          ))}
          <AppText variant="caption" tone="muted">Left mark: morning. Right mark: evening.</AppText>
        </View>
      </Card>
      <AppText variant="title" weight="bold">
        {dateLabel(day, true)}
      </AppText>
      {forSpaces.map((s) => (
        <Card key={s.id} tag={`${s.capacityMax} guests max`} title={s.name}>
          {(['morning', 'evening'] as const).map((part) => {
            const b = ofDay.find((x) => x.spaceId === s.id && slotParts(x.slot as 'morning').includes(part));
            if (b)
              return (
                <ListRow
                  key={part}
                  icon={part === 'morning' ? 'weather-sunny' : 'weather-night'}
                  iconBg={b.status === 'hold' ? color.warningSoft : color.primarySoft}
                  iconColor={b.status === 'hold' ? color.warning : color.primary}
                  title={b.title}
                  subtitle={`${SLOT_LABEL[b.slot]} · ${b.guests} pax${b.status === 'hold' && b.holdExpiresAt ? ` · ${timeLeft(b.holdExpiresAt)}` : ''}${b.duePaise ? ` · ${formatINRShort(b.duePaise)} due` : ''}`}
                  right={<StatusBadge status={b.status} />}
                  onPress={() => router.push(`/booking/${b.id}`)}
                />
              );
            return (
              <ListRow
                key={part}
                icon={part === 'morning' ? 'weather-sunny' : 'weather-night'}
                iconBg={color.successSoft}
                iconColor={color.success}
                title={`${SLOT_LABEL[part]} — free`}
                subtitle={day < today ? 'Past date' : can('crm.manage') ? 'Tap to book this slot' : 'Available'}
                onPress={day >= today && can('crm.manage') ? () => router.push(`/booking/new?date=${day}&slot=${part}&spaceId=${s.id}`) : undefined}
              />
            );
          })}
        </Card>
      ))}
      {!sp ? <Skeleton shape={['list']} /> : !forSpaces.length ? <AppText tone="muted">No halls yet. The owner can add one in Menu, Halls.</AppText> : null}
      {can('crm.manage') && day >= today ? <BigButton icon="calendar-plus" label="Book this day" onPress={() => router.push(`/booking/new?date=${day}`)} /> : null}
    </ScrollView>
  );
}
