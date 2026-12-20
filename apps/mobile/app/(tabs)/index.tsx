import { View } from 'react-native';
import { router } from 'expo-router';
import { ScrollView, RefreshControl } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { AppText, Badge, BigButton, Card, CurvedHeader, IconTile, EmptyState, ErrorBanner, HeaderIcon, Icon, ListRow, Loading, SectionHeader, StatTile, StatusBadge } from '@/components';
import { color, pastel } from '@/theme';
import { useT } from '@/i18n/context';
import { useAuth } from '@/lib/auth';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/store';
import { dateLabel, formatINRShort, greeting, relDay, SLOT_LABEL, timeLeft } from '@/lib/format';
import type { Dashboard, EventCard, MyDay } from '@/lib/types';

const hhmm = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });

/** For anyone with a staff profile: check in/out, next shift, my tasks. */
function MyDayCard() {
  const { data } = useApi<MyDay>('/v1/hr/me');
  if (!data?.staff) return null;
  const t = data.today;
  const next = data.shifts[0];
  return (
    <Card tag="My day" title={t ? (t.checkOutAt ? `Done for today · ${hhmm(t.checkOutAt)}` : `Checked in at ${hhmm(t.checkInAt)}`) : 'Not checked in yet'} green={!!t}>
      {next ? <AppText variant="caption" tone="muted">Next shift: {relDay(next.date)} {next.startTime}–{next.endTime}{next.bookingTitle ? ` · ${next.bookingTitle}` : ''}{next.roleNote ? ` · ${next.roleNote}` : ''}</AppText> : null}
      <View className="mt-3 flex-row gap-3">
        {!t?.checkOutAt ? <View className="flex-1"><BigButton compact icon={t ? 'logout-variant' : 'login-variant'} label={t ? 'Check out' : 'Check in'} onPress={() => router.push('/checkin')} /></View> : null}
        <View className="flex-1"><BigButton compact variant="soft" icon="checkbox-marked-outline" label={`Tasks${data.tasks.length ? ` (${data.tasks.length})` : ''}`} onPress={() => router.push('/tasks')} /></View>
      </View>
    </Card>
  );
}

function EventRow({ e, money }: { e: EventCard; money: boolean }) {
  return (
    <ListRow
      icon={e.slot === 'morning' ? 'weather-sunny' : e.slot === 'evening' ? 'weather-night' : 'calendar-blank'}
      iconBg={e.status === 'hold' ? pastel.sun : pastel.blueSoft}
      iconColor={e.status === 'hold' ? pastel.amber : pastel.blueText}
      title={e.title}
      subtitle={`${relDay(e.date)} · ${SLOT_LABEL[e.slot]} · ${e.spaceName ?? ''} · ${e.guests} pax${e.status === 'hold' && e.holdExpiresAt ? ` · hold ${timeLeft(e.holdExpiresAt)}` : ''}`}
      right={money && e.duePaise ? <AppText variant="caption" weight="bold" tone="warning">{formatINRShort(e.duePaise)} due</AppText> : <StatusBadge status={e.status} />}
      onPress={() => router.push(`/booking/${e.id}`)}
    />
  );
}

/** Home: today first, then money, leads and stock — each block only for roles that can see it. */
export default function Home() {
  const { t } = useT();
  const { user } = useAuth();
  const { org, can } = useSession();
  const { data, error, loading, refreshing, refresh } = useApi<Dashboard>(org ? '/v1/dashboard' : null);
  const money = can('money.view');
  const first = (user?.name ?? '').split(' ')[0];
  return (
    <View className="flex-1 bg-background">
      <ScrollView contentContainerStyle={{ paddingBottom: 140 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[color.primaryFill]} />}>
        <CurvedHeader greeting={`${t(greeting() as 'greet.morning')}${first ? `, ${first}` : ''}`} place={org ? `${org.name} · ${org.city}` : undefined} onMenu={() => router.push('/menu')} right={<HeaderIcon icon="cog-outline" label="Settings" onPress={() => router.push('/settings')} />}>
          {data ? (
            <View className="flex-row items-center gap-3 rounded-card bg-surface p-4" style={{ elevation: 2 }}>
              <View className="h-12 w-12 items-center justify-center rounded-tile bg-primary-soft">
                <Icon name="calendar-star" size={26} color={color.primary} />
              </View>
              <View className="flex-1">
                <AppText variant="caption" tone="muted">
                  {dateLabel(data.today, true)}
                </AppText>
                <AppText variant="bodyLg" weight="bold">
                  {data.todayEvents.length ? `${data.todayEvents.length} event${data.todayEvents.length > 1 ? 's' : ''} today` : 'No events today'}
                </AppText>
              </View>
              {data.holdsExpiringSoon ? <Badge tone="sun" icon="timer-sand" label={`${data.holdsExpiringSoon} hold${data.holdsExpiringSoon > 1 ? 's' : ''} expiring`} /> : null}
            </View>
          ) : null}
        </CurvedHeader>
        <View className="gap-5 px-4">
          <ErrorBanner error={error} onRetry={refresh} />
          {loading && !data ? <Loading /> : null}
          {can('self.service') ? <MyDayCard /> : null}
          {can('reports.view') || can('approvals.manage') || can('enquiry.log') ? (
            <View className="flex-row gap-3">
              {can('reports.view') || can('approvals.manage') ? <IconTile icon="view-dashboard-outline" label="Command centre" onPress={() => router.push('/command')} /> : null}
              {can('enquiry.log') ? <IconTile icon="phone-in-talk-outline" label="Enquiries" onPress={() => router.push('/enquiries')} /> : null}
              {can('approvals.manage') ? <IconTile icon="check-decagram-outline" label="Approvals" onPress={() => router.push('/approvals')} /> : can('housekeeping.use') ? <IconTile icon="broom" label="Housekeeping" onPress={() => router.push('/housekeeping')} /> : null}
            </View>
          ) : null}
          {can('pos.use') || can('rooms.manage') || can('hrms.manage') || can('reports.view') ? (
            <View className="flex-row gap-3">
              {can('pos.use') && org?.venueType !== 'banquet' ? <IconTile icon="coffee-outline" label="Cafe" onPress={() => router.push('/cafe')} /> : null}
              {can('rooms.manage') && (org?.venueType === 'hotel' || org?.venueType === 'unified') ? <IconTile icon="bed-outline" label="Rooms" onPress={() => router.push('/rooms')} /> : null}
              {can('hrms.manage') ? <IconTile icon="account-hard-hat-outline" label="Staff" onPress={() => router.push('/hr')} /> : null}
              {can('reports.view') ? <IconTile icon="chart-box-outline" label="Reports" onPress={() => router.push('/reports')} /> : null}
            </View>
          ) : null}
          {data ? (
            <>
              {data.todayEvents.length ? (
                <Animated.View entering={FadeInDown.springify().damping(18)}>
                  <Card tag="01 · Today" title="Happening today" green>
                    {data.todayEvents.map((e) => <EventRow key={e.id} e={e} money={money} />)}
                  </Card>
                </Animated.View>
              ) : null}
              {data.money ? (
                <Animated.View entering={FadeInDown.delay(60).springify().damping(18)} className="gap-3">
                  <SectionHeader n={2} title="Money" />
                  <View className="flex-row gap-3">
                    <StatTile icon="cash-check" tone="green" label="Collected this month" value={formatINRShort(data.money.collectedThisMonthPaise)} />
                    <StatTile icon="cash-clock" tone="peach" label="Due in 7 days" value={formatINRShort(data.money.dueThisWeekPaise)} />
                  </View>
                  {data.money.overdueBookings ? (
                    <Card>
                      <View className="flex-row items-center gap-3">
                        <Icon name="alert-circle-outline" size={24} color={color.danger} />
                        <AppText className="flex-1">
                          <AppText weight="bold" tone="danger">{formatINRShort(data.money.overduePaise)} overdue</AppText> across {data.money.overdueBookings} booking{data.money.overdueBookings > 1 ? 's' : ''}
                        </AppText>
                      </View>
                    </Card>
                  ) : null}
                </Animated.View>
              ) : null}
              {data.leads ? (
                <Animated.View entering={FadeInDown.delay(120).springify().damping(18)} className="gap-3">
                  <SectionHeader n={3} title="Leads" action={t('common.explore')} onAction={() => router.push('/leads')} />
                  <View className="flex-row gap-3">
                    <StatTile icon="account-alert-outline" tone="blue" label="New — call them" value={String(data.leads.new)} sub={`${data.leads.open} open in total`} onPress={() => router.push('/leads')} />
                    <StatTile icon="trophy-outline" tone="green" label="Won in 30 days" value={String(data.leads.won30)} sub={data.leads.won30 + data.leads.lost30 ? `${Math.round((data.leads.won30 / (data.leads.won30 + data.leads.lost30)) * 100)}% win rate` : 'No results yet'} />
                  </View>
                </Animated.View>
              ) : null}
              <Animated.View entering={FadeInDown.delay(180).springify().damping(18)} className="gap-3">
                <SectionHeader n={4} title="Next 7 days" action={t('common.explore')} onAction={() => router.push('/calendar')} />
                {data.weekEvents.length ? (
                  <Card>{data.weekEvents.slice(0, 8).map((e) => <EventRow key={e.id} e={e} money={money} />)}</Card>
                ) : (
                  <EmptyState icon="calendar-blank-outline" title="A quiet week" body="No events booked in the next 7 days." action={can('crm.manage') ? 'New booking' : undefined} onAction={() => router.push('/booking/new')} />
                )}
              </Animated.View>
              {data.stock ? (
                <Card onPress={() => router.push('/stock')}>
                  <View className="flex-row items-center gap-3">
                    <View className="h-11 w-11 items-center justify-center rounded-tile" style={{ backgroundColor: data.stock.lowItems ? pastel.peach : pastel.leafSoft }}>
                      <Icon name={data.stock.lowItems ? 'package-variant' : 'package-variant-closed-check'} size={24} color={data.stock.lowItems ? pastel.amber : pastel.leafText} />
                    </View>
                    <View className="flex-1">
                      <AppText weight="bold">{data.stock.lowItems ? `${data.stock.lowItems} item${data.stock.lowItems > 1 ? 's' : ''} running low` : 'Stock looks fine'}</AppText>
                      <AppText variant="caption" tone="muted">
                        Tap to see what to buy for upcoming events
                      </AppText>
                    </View>
                    <Icon name="chevron-right" size={22} color={color.inkSubtle} />
                  </View>
                </Card>
              ) : null}
            </>
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}
