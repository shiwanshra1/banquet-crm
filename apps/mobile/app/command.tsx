import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { AppText, Badge, Bar, BarChart, Card, Donut, EmptyState, ErrorBanner, Icon, Legend, ListRow, Pending, PressScale, Ring, Screen, SectionHeader, Segmented, Sheet, StatTile } from '@/components';
import { chartSeries, color, useTheme } from '@/theme';
import { useApi } from '@/lib/store';
import { useSession } from '@/lib/session';
import { dateLabel, formatINR, formatINRShort } from '@/lib/format';
import { DEPT_LABEL, hkColor, HK_LABEL, OUTLET_ICON, STATE_LABEL, stayColor } from '@/lib/labels3';
import type { Command, FloorRoom } from '@/lib/types3';
import type { IconName } from '@/components';

const STATES = ['occupied', 'overdue', 'departing', 'arriving', 'vacant'];
const HK = ['clean', 'inspected', 'dirty', 'cleaning', 'out_of_order'];
const rupees = (p: number) => formatINRShort(p);
const day = (d: string) => String(Number(d.slice(8)));

/** Owner's one-screen view: money vs target, rooms (floor map), outlets, people, inbox, alerts. */
export default function CommandCentre() {
  useTheme();
  const { can } = useSession();
  const { data, error, refresh, refreshing } = useApi<Command>('/v1/command');
  const [mapMode, setMapMode] = useState<'stay' | 'hk'>('stay');
  const [room, setRoom] = useState<FloorRoom | null>(null);
  if (!data) return <Screen title="Command centre"><Pending error={error} onRetry={refresh} shape={['money', 'heading', 'list', 'heading', 'stats', 'donut']} /></Screen>;
  const m = data.money;
  const floors = [...new Set(data.rooms.floorMap.map((r) => r.floor))].sort((a, b) => b.localeCompare(a, 'en', { numeric: true }));
  const inbox: { icon: IconName; label: string; n: number; path: string; urgent?: boolean }[] = [
    { icon: 'check-decagram-outline', label: 'Approvals', n: data.inbox.approvals, path: '/approvals' },
    { icon: 'account-plus-outline', label: 'Join requests', n: data.inbox.joinRequests, path: '/approvals' },
    { icon: 'wrench-outline', label: `Repairs${data.inbox.urgentTickets ? ` (${data.inbox.urgentTickets} urgent)` : ''}`, n: data.inbox.openTickets, path: '/tickets', urgent: data.inbox.urgentTickets > 0 },
    { icon: 'phone-return-outline', label: 'Follow-ups due', n: data.inbox.followUpsDue, path: '/enquiries' },
  ];
  return (
    <Screen title="Command centre" subtitle={`${data.name ?? ''} · ${dateLabel(data.today)}`} onRefresh={refresh} refreshing={refreshing}>
      <ErrorBanner error={error} onRetry={refresh} />
      {data.inbox.dayNotClosed && can('money.view') ? (
        <PressScale onPress={() => router.push('/night-audit')} accessibilityRole="button" className="flex-row items-center gap-2 rounded-tile bg-warning-soft px-4 py-2">
          <Icon name="weather-night" size={22} color={color.warning} />
          <AppText variant="caption" weight="medium" className="flex-1">Yesterday was not closed. Tap to close it.</AppText>
          <Icon name="chevron-right" size={20} color={color.warning} />
        </PressScale>
      ) : null}

      {/* Money: only for people allowed to see it */}
      {m ? <Card tag="Money" title={`Today ${formatINR(m.todayPaise)}`}>
        <View className="flex-row items-center gap-4">
          {m.targetPct !== null ? <Ring pct={m.targetPct} size={76} label="of monthly target" /> : null}
          <View className="flex-1 gap-1">
            <AppText variant="caption" tone="muted">This month so far</AppText>
            <AppText variant="headline" weight="bold">{rupees(m.mtdPaise)}</AppText>
            <AppText variant="caption" tone="muted">
              {m.targetPaise ? `Target ${rupees(m.targetPaise)} · on pace for ${rupees(m.projectedPaise)}` : `On pace for ${rupees(m.projectedPaise)} · set a target in Set up property`}
            </AppText>
          </View>
        </View>
        <View className="mt-4">
          <BarChart
            labels={m.last14.map((d) => day(d.date))}
            stacks={[
              { name: 'Rooms', values: m.last14.map((d) => d.roomsPaise), color: color.action },
              { name: 'Food', values: m.last14.map((d) => d.fnbPaise), color: color.successFill },
              { name: 'Banquet', values: m.last14.map((d) => d.banquetPaise), color: chartSeries()[2]! },
            ]}
            format={rupees}
          />
          <View className="mt-2"><Legend items={[{ label: 'Rooms', color: color.action }, { label: 'Food & drink', color: color.successFill }, { label: 'Banquet', color: chartSeries()[2]! }]} /></View>
        </View>
      </Card> : null}

      {data.alerts.length ? (
        <View className="gap-2">
          {data.alerts.map((a) => (
            <Animated.View key={a.label} entering={FadeInDown.duration(300)} className={`flex-row items-center gap-2 rounded-tile px-4 py-2 ${a.tone === 'down' ? 'bg-danger-soft' : 'bg-success-soft'}`}>
              <Icon name={a.tone === 'down' ? 'trending-down' : 'trending-up'} size={22} color={a.tone === 'down' ? color.danger : color.success} />
              <AppText variant="caption" className="flex-1">
                <AppText variant="caption" weight="bold">{a.label}</AppText> {a.tone === 'down' ? 'down' : 'up'} {Math.abs(a.pct)}% vs a usual {DAYS[new Date().getDay()]} ({rupees(a.usualPaise)})
              </AppText>
            </Animated.View>
          ))}
        </View>
      ) : null}

      {/* Inbox */}
      <SectionHeader title="Needs you" />
      <Card>
        {inbox.map((i, k) => (
          <ListRow key={i.label + k} icon={i.icon} iconBg={i.urgent ? color.dangerSoft : i.n ? color.warningSoft : color.successSoft} iconColor={i.urgent ? color.danger : i.n ? color.warning : color.success} title={i.label} right={<Badge tone={i.n ? (i.urgent ? 'danger' : 'sun') : 'green'} label={i.n ? String(i.n) : 'Clear'} />} onPress={() => router.push(i.path as never)} />
        ))}
      </Card>

      {/* Rooms */}
      {data.rooms.total ? (
        <>
          <SectionHeader title="Rooms tonight" action={can('reports.view') ? 'Forecast' : undefined} onAction={() => router.push('/insights')} />
          <View className="flex-row gap-2">
            <StatTile icon="bed" label="Occupancy" value={`${data.rooms.occupancyPct}%`} sub={`${data.rooms.occupied} of ${data.rooms.sellable} sellable`} />
            <StatTile icon="swap-horizontal" tone="green" label="Arrive / leave" value={`${data.rooms.arrivals} / ${data.rooms.departures}`} sub={data.rooms.overdue ? `${data.rooms.overdue} past check-out` : `${data.rooms.inHouse} in house`} onPress={() => router.push('/rooms')} />
          </View>
          <Card>
            <Segmented options={[{ value: 'stay', label: 'Who is in' }, { value: 'hk', label: 'Cleaning' }]} value={mapMode} onChange={setMapMode} />
            <View className="mt-2 gap-2">
              {floors.map((f) => (
                <View key={f} className="flex-row items-start gap-2">
                  <AppText variant="tag" tone="muted" weight="bold" style={{ width: 30, marginTop: 10 }}>{f === '—' ? '—' : `F${f}`}</AppText>
                  <View className="flex-1 flex-row flex-wrap gap-2">
                    {data.rooms.floorMap.filter((r) => r.floor === f).map((r) => {
                      const c = mapMode === 'stay' ? stayColor(r.state) : hkColor(r.hkStatus);
                      return (
                        <PressScale key={r.id} scale={0.9} onPress={() => setRoom(r)} accessibilityRole="button" accessibilityLabel={`Room ${r.number}: ${STATE_LABEL[r.state]}, ${HK_LABEL[r.hkStatus]}`} style={{ backgroundColor: c.bg, minWidth: 56, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}>
                          <AppText variant="label" weight="bold" style={{ color: c.fg }}>{r.number}</AppText>
                        </PressScale>
                      );
                    })}
                  </View>
                </View>
              ))}
            </View>
            <View className="mt-2">
              <Legend items={mapMode === 'stay' ? STATES.filter((k) => k !== 'overdue' || data.rooms.overdue > 0).map((k) => ({ label: STATE_LABEL[k]!, color: stayColor(k).bg })) : HK.map((k) => ({ label: HK_LABEL[k]!, color: hkColor(k).bg }))} />
            </View>
          </Card>
          {data.noShowRisk.length ? (
            <Card tag="Might not come" title="Call these guests to confirm">
              {data.noShowRisk.map((r) => <ListRow key={r.id} icon="account-question-outline" iconBg={color.warningSoft} iconColor={color.warning} title={r.guestName} subtitle={`${dateLabel(r.checkIn)} · ${r.why.join(', ')}`} right={<Badge tone={r.level === 'high' ? 'danger' : 'sun'} label={`${r.risk}%`} />} />)}
            </Card>
          ) : null}
        </>
      ) : (
        <EmptyState icon="office-building-cog-outline" title="Finish setting up" body="Add room types and floors to see the floor map." action="Open setup" onAction={() => router.push('/setup')} />
      )}

      {/* Outlets */}
      {data.outlets.length ? (
        <>
          <SectionHeader title="Outlets" />
          <Card>
            <View className="gap-2">
              {data.outlets.map((o) => (
                <View key={o.id} className="gap-1">
                  <View className="flex-row items-center gap-2">
                    <Icon name={(OUTLET_ICON[o.type] ?? 'store-outline') as IconName} size={18} color={color.primary} />
                    <AppText weight="medium" className="flex-1">{o.name}</AppText>
                    <AppText variant="caption" tone="muted">today {rupees(o.todayPaise)}</AppText>
                  </View>
                  <Bar label="This month" value={o.mtdPaise} max={Math.max(o.targetPaise, o.mtdPaise, 1)} right={o.targetPaise ? `${rupees(o.mtdPaise)} of ${rupees(o.targetPaise)}` : rupees(o.mtdPaise)} tint={o.targetPct !== null && o.targetPct >= 100 ? color.successFill : color.action} />
                </View>
              ))}
            </View>
          </Card>
        </>
      ) : null}

      {/* People */}
      <SectionHeader title="People on duty" action="Staff board" onAction={() => router.push('/board')} />
      <Card>
        {data.people.total ? (
          <Donut
            parts={data.people.byDept.map((d) => ({ label: `${DEPT_LABEL[d.department] ?? d.department} (${d.present}/${d.total})`, value: d.present }))}
            center={`${data.people.present}/${data.people.total}`}
            sub="present"
          />
        ) : <AppText tone="muted">Add staff in Staff & attendance to see who is on duty.</AppText>}
        <View className="mt-2 rounded-tile bg-primary-soft p-4">
          <AppText variant="label" weight="bold">Suggested for today</AppText>
          <AppText variant="caption" tone="muted">
            Housekeeping {data.people.suggested.housekeeping} · Service {data.people.suggested.service} · Kitchen {data.people.suggested.kitchen} · Front desk {data.people.suggested.frontDesk}
          </AppText>
          {data.people.suggested.reasons.length ? <AppText variant="tag" tone="muted">{data.people.suggested.reasons.join(' · ')}</AppText> : null}
        </View>
      </Card>

      {/* Today at a glance */}
      <SectionHeader title="Today at a glance" />
      <View className="flex-row gap-2">
        <StatTile icon="phone-in-talk-outline" label="Enquiries" value={String(data.enquiriesToday.total)} sub={`${data.enquiriesToday.booked} booked · ${data.enquiriesToday.lost} lost`} onPress={() => router.push('/enquiries/stats')} />
        <StatTile icon="star-outline" tone="peach" label="Guest rating (30 d)" value={data.feedback30.average !== null ? `${data.feedback30.average}★` : '—'} sub={`${data.feedback30.count} reviews`} onPress={() => router.push('/feedback')} />
      </View>
      <View className="flex-row gap-2">
        <StatTile icon="package-variant" tone={data.stock.lowItems ? 'danger' : 'green'} label="Low stock items" value={String(data.stock.lowItems)} sub={data.stock.valueByPlace.map((v) => `${v.name} ${rupees(v.valuePaise)}`).join(' · ') || undefined} onPress={() => router.push('/stock/places')} />
        <StatTile icon="party-popper" tone="blue" label="Events today" value={String(data.eventsToday.length)} sub={data.eventsToday.map((e) => `${e.title} (${e.guests})`).join(', ') || 'None'} onPress={() => router.push('/calendar')} />
      </View>

      <Sheet visible={!!room} onClose={() => setRoom(null)} title={room ? `Room ${room.number}` : ''}>
        {room ? (
          <>
            <View className="flex-row gap-2">
              <Badge tone={room.state === 'vacant' ? 'green' : 'blue'} label={STATE_LABEL[room.state] ?? room.state} />
              <Badge tone={room.hkStatus === 'dirty' ? 'peach' : room.hkStatus === 'out_of_order' ? 'danger' : 'green'} label={HK_LABEL[room.hkStatus] ?? room.hkStatus} />
              <Badge tone="lavender" label={room.type} />
            </View>
            {room.guest ? <AppText>Guest: <AppText weight="bold">{room.guest}</AppText></AppText> : null}
            <ListRow icon="bed-outline" title="Open rooms" onPress={() => { setRoom(null); router.push('/rooms'); }} />
            <ListRow icon="broom" title="Housekeeping board" onPress={() => { setRoom(null); router.push('/housekeeping'); }} />
          </>
        ) : null}
      </Sheet>
    </Screen>
  );
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
