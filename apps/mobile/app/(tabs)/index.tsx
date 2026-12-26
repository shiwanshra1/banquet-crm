import { useEffect, useMemo, useState } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppText, ErrorBanner, HomesHome, Icon, type IconName, Pending, PressScale, PullScroll, SceneHeader, Skeleton } from '@/components';
import { color, elevation, useTheme } from '@/theme';
import { useT } from '@/i18n/context';
import { useAuth } from '@/lib/auth';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/store';
import { dateLabel, formatINRShort, greeting, relDay, SLOT_LABEL } from '@/lib/format';
import { hhmm } from '@/lib/labels3';
import type { Dashboard, MyDay, Waiting } from '@/lib/types';

interface Slide { key: string; icon: IconName; tag: string; big: string; small: string; path: string }

/** One line, one tap: 56 tall, never wraps. */
function Slim({ icon, title, right, tone = 'blue', onPress, testID }: { icon: IconName; title: string; right?: string; tone?: 'blue' | 'now'; onPress: () => void; testID?: string }) {
  useTheme();
  const now = tone === 'now';
  return (
    <PressScale testID={testID} onPress={onPress} tick scale={0.98} accessibilityRole="button" className="flex-row items-center gap-2 rounded-tile border border-border bg-surface px-4" style={[{ minHeight: 56 }, elevation.card]}>
      <View className={`h-10 w-10 items-center justify-center rounded-tile ${now ? 'bg-warning-soft' : 'bg-primary-soft'}`}>
        <Icon name={icon} size={22} color={now ? color.warning : color.primary} />
      </View>
      <AppText weight="medium" className="flex-1" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{title}</AppText>
      {right ? <AppText variant="caption" tone="muted">{right}</AppText> : null}
      <Icon name="chevron-right" size={22} color={color.inkSubtle} />
    </PressScale>
  );
}

/**
 * Home: the hotel itself in the sky of the moment, one card to swipe through today's facts, and today's
 * work as one-line cards. Nothing that already has a tab, and no setup chores.
 */
export default function Home() {
  const { org } = useSession();
  return org?.venueType === 'airbnb' ? <HomesHome /> : <HotelHome />;
}

function HotelHome() {
  useTheme();
  const { t } = useT();
  const { user } = useAuth();
  const { org, can } = useSession();
  const { width } = useWindowDimensions();
  const { data, error, refreshing, refresh } = useApi<Dashboard>(org ? '/v1/dashboard' : null);
  const { data: my, refresh: refreshMy } = useApi<MyDay>(org && can('self.service') ? '/v1/hr/me' : null);
  const [page, setPage] = useState(0);
  const [seen, setSeen] = useState<string | null>(null);
  const waiting = useMemo(() => data?.waiting ?? [], [data]);
  const stamp = waiting.map((w) => `${w.key}:${w.count}`).join('|');
  useEffect(() => {
    void AsyncStorage.getItem(`bell:${org?.id}`).then((v) => setSeen(v ?? ''));
  }, [org?.id, stamp]);
  const first = (user?.name ?? '').split(' ')[0];

  const slides = useMemo<Slide[]>(() => {
    if (!data) return [];
    const out: Slide[] = [];
    if (my?.staff && my.next !== 'done')
      out.push({ key: 'me', icon: my.next === 'in' ? 'login-variant' : 'logout-variant', tag: 'My day', big: my.next === 'in' ? 'Check in' : `In since ${hhmm(my.today?.checkInAt)}`, small: my.shifts[0] ? `${relDay(my.shifts[0].date)} ${my.shifts[0].startTime}–${my.shifts[0].endTime}` : my.next === 'in' ? 'Type the code from your manager' : 'Tap to check out', path: '/checkin' });
    if (can('events.view')) {
      const e = data.todayEvents[0] ?? data.weekEvents[0];
      out.push({ key: 'event', icon: 'calendar-star', tag: dateLabel(data.today as never), big: data.todayEvents.length ? `${data.todayEvents.length} ${data.todayEvents.length > 1 ? 'events' : 'event'} today` : 'No events today', small: e ? `${e.title} · ${relDay(e.date)} · ${SLOT_LABEL[e.slot]} · ${e.guests} guests` : 'Nothing booked in the next 7 days', path: e ? `/booking/${e.id}` : '/calendar' });
    }
    if (data.rooms && (can('rooms.manage') || can('housekeeping.use') || can('reports.view')))
      out.push({ key: 'rooms', icon: 'bed-outline', tag: 'Rooms tonight', big: `${data.rooms.inHouse} of ${data.rooms.total} taken`, small: `${data.rooms.arrivals} arriving · ${data.rooms.departures} leaving`, path: can('rooms.manage') ? '/rooms' : can('housekeeping.use') ? '/housekeeping' : '/command' });
    if (data.money)
      out.push({ key: 'money', icon: 'cash-check', tag: 'Event money this month', big: formatINRShort(data.money.collectedThisMonthPaise), small: data.money.overdueBookings ? `${formatINRShort(data.money.overduePaise)} overdue on ${data.money.overdueBookings} ${data.money.overdueBookings > 1 ? 'events' : 'event'}` : `${formatINRShort(data.money.dueThisWeekPaise)} due in 7 days`, path: can('reports.view') ? '/reports' : '/calendar' });
    if (!out.length) out.push({ key: 'day', icon: 'calendar-today', tag: dateLabel(data.today as never), big: waiting.length ? 'Your work for today' : 'All clear today', small: waiting[0]?.title ?? 'New work will show here', path: waiting[0]?.path ?? '/tasks' });
    return out;
  }, [data, my, can, waiting]);

  const tips = useMemo<{ icon: IconName; title: string; path: string }[]>(() => {
    if (!data) return [];
    const out: { icon: IconName; title: string; path: string }[] = [];
    if (can('crm.manage') && !data.weekEvents.length && !data.todayEvents.length && data.leads?.open) out.push({ icon: 'lightbulb-on-outline', title: `Quiet week: call your ${data.leads.open} open leads`, path: '/leads' });
    if (data.rooms && data.rooms.total && can('reports.view') && data.rooms.inHouse / data.rooms.total < 0.4) out.push({ icon: 'lightbulb-on-outline', title: 'Rooms are quiet: check the suggested rate', path: '/insights' });
    return out;
  }, [data, can]);

  const cardW = Math.min(width, 720) - 32;
  return (
    <View className="flex-1 bg-background" testID="home">
      <PullScroll contentContainerStyle={{ paddingBottom: 140 }} refreshing={refreshing} onRefresh={() => { refresh(); refreshMy(); }}>
        <SceneHeader
          greeting={`${t(greeting() as 'greet.morning')}${first ? `, ${first}` : ''}`}
          place={org ? `${org.name} · ${org.city}` : undefined}
          occupancy={data?.rooms?.total ? data.rooms.inHouse / data.rooms.total : 0}
          event={!!data?.todayEvents.length}
          bell={!!stamp && seen !== null && seen !== stamp}
          onMenu={() => router.push('/menu')}
          onSearch={() => router.push('/search')}
          onBell={() => router.push('/inbox')}
        >
          {data ? (
            <View className="overflow-hidden rounded-card bg-surface" style={{ elevation: 4 }}>
              <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / cardW))}>
                {slides.map((s) => (
                  <PressScale key={s.key} testID={`slide-${s.key}`} onPress={() => router.push(s.path as never)} tick scale={0.98} accessibilityRole="button" className="flex-row items-center gap-4 p-4" style={{ width: cardW, minHeight: 104 }}>
                    <View className="h-14 w-14 items-center justify-center rounded-tile bg-primary-soft">
                      <Icon name={s.icon} size={30} color={color.primary} />
                    </View>
                    <View className="flex-1">
                      <AppText variant="caption" tone="muted" numberOfLines={1}>{s.tag}</AppText>
                      <AppText variant="title" weight="bold" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} tabular>{s.big}</AppText>
                      <AppText variant="caption" tone="muted" numberOfLines={1}>{s.small}</AppText>
                    </View>
                  </PressScale>
                ))}
              </ScrollView>
              {slides.length > 1 ? (
                <View className="flex-row justify-center gap-1 pb-2" accessible accessibilityLabel={`${page + 1} / ${slides.length}`}>
                  {slides.map((s, i) => <View key={s.key} className={`h-1.5 rounded-chip ${i === page ? 'w-4 bg-action' : 'w-1.5 bg-border'}`} />)}
                </View>
              ) : null}
            </View>
          ) : error ? null : <Skeleton shape={['slide']} />}
        </SceneHeader>
        <View className="gap-2 px-4 pt-4">
          <ErrorBanner error={data ? error : null} onRetry={refresh} />
          {!data ? <Pending error={error} onRetry={refresh} shape={['heading', 'slims']} /> : (
            <>
              <AppText variant="bodyLg" weight="bold" className="pt-2">{waiting.length ? 'Today' : 'All clear for today'}</AppText>
              {waiting.slice(0, 5).map((w: Waiting) => <Slim key={w.key} testID={`wait-${w.key}`} icon={w.icon as IconName} title={w.title} tone={w.level === 'now' ? 'now' : 'blue'} onPress={() => router.push(w.path as never)} />)}
              {waiting.length > 5 ? <Slim icon="dots-horizontal" title={`${waiting.length - 5} more`} onPress={() => router.push('/inbox')} /> : null}
              {tips.length ? <AppText variant="bodyLg" weight="bold" className="pt-4">Suggestions</AppText> : null}
              {tips.slice(0, 2).map((x) => <Slim key={x.title} icon={x.icon} title={x.title} onPress={() => router.push(x.path as never)} />)}
            </>
          )}
        </View>
      </PullScroll>
    </View>
  );
}
