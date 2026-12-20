import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { AppText, Badge, Bar, BarChart, Card, Donut, EmptyState, ErrorBanner, Icon, IconTile, Legend, ListRow, Loading, PressScale, Ring, Screen, SectionHeader, Segmented, Sheet, StatTile } from '@/components';
import { color, pastel } from '@/theme';
import { useApi } from '@/lib/store';
import { useSession } from '@/lib/session';
import { dateLabel, formatINR, formatINRShort } from '@/lib/format';
import { DEPT_LABEL, HK_COLOR, HK_LABEL, OUTLET_ICON, STATE_LABEL } from '@/lib/labels3';
import type { Command, FloorRoom } from '@/lib/types3';
import type { IconName } from '@/components';

const STATE_COLOR: Record<string, { bg: string; fg: string }> = {
  occupied: { bg: pastel.blue, fg: '#fff' },
  departing: { bg: '#F4A261', fg: '#fff' },
  arriving: { bg: pastel.blueSoft, fg: pastel.blueText },
  vacant: { bg: pastel.leafSoft, fg: pastel.leafText },
};
const rupees = (p: number) => formatINRShort(p);
const day = (d: string) => String(Number(d.slice(8)));

/** Owner's one-screen view: money vs target, rooms (floor map), outlets, people, inbox, alerts. */
export default function CommandCentre() {
  const { can } = useSession();
  const { data, error, refresh, refreshing } = useApi<Command>('/v1/command');
  const [mapMode, setMapMode] = useState<'stay' | 'hk'>('stay');
  const [room, setRoom] = useState<FloorRoom | null>(null);
  if (!data) return <Screen title="Command centre">{error ? <ErrorBanner error={error} onRetry={refresh} /> : <Loading />}</Screen>;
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
        <PressScale onPress={() => router.push('/night-audit')} accessibilityRole="button" className="flex-row items-center gap-3 rounded-tile bg-soon px-4 py-3">
          <Icon name="weather-night" size={22} color={pastel.amber} />
          <AppText variant="caption" weight="medium" className="flex-1">Yesterday was not closed. Tap to do the night audit.</AppText>
          <Icon name="chevron-right" size={20} color={pastel.amber} />
        </PressScale>
      ) : null}

      {/* Money */}
      <Card tag="Money" title={`Today ${formatINR(m.todayPaise)}`}>
        <View className="flex-row items-center gap-4">
          {m.targetPct !== null ? <Ring pct={m.targetPct} size={76} label="of monthly target" /> : null}
          <View className="flex-1 gap-1">
            <AppText variant="caption" tone="muted">This month so far</AppText>
            <AppText variant="headline" weight="bold">{rupees(m.mtdPaise)}</AppText>
            <AppText variant="caption" tone="muted">
              {m.targetPaise ? `Target ${rupees(m.targetPaise)} · on pace for ${rupees(m.projectedPaise)}` : `On pace for ${rupees(m.projectedPaise)} · set a target in Setup`}
            </AppText>
          </View>
        </View>
        <View className="mt-4">
          <BarChart
            labels={m.last14.map((d) => day(d.date))}
            stacks={[
              { name: 'Rooms', values: m.last14.map((d) => d.roomsPaise), color: pastel.blue },
              { name: 'Food', values: m.last14.map((d) => d.fnbPaise), color: pastel.leaf },
              { name: 'Banquet', values: m.last14.map((d) => d.banquetPaise), color: '#F4A261' },
            ]}
            format={rupees}
          />
          <View className="mt-2"><Legend items={[{ label: 'Rooms', color: pastel.blue }, { label: 'Food & drink', color: pastel.leaf }, { label: 'Banquet', color: '#F4A261' }]} /></View>
        </View>
      </Card>

      {data.alerts.length ? (
        <View className="gap-2">
          {data.alerts.map((a) => (
            <Animated.View key={a.label} entering={FadeInDown.duration(300)} className={`flex-row items-center gap-3 rounded-tile px-4 py-3 ${a.tone === 'down' ? 'bg-danger-soft' : 'bg-success-soft'}`}>
              <Icon name={a.tone === 'down' ? 'trending-down' : 'trending-up'} size={22} color={a.tone === 'down' ? pastel.danger : pastel.leafText} />
              <AppText variant="caption" className="flex-1">
                <AppText variant="caption" weight="bold">{a.label}</AppText> {a.tone === 'down' ? 'down' : 'up'} {Math.abs(a.pct)}% vs a usual {DAYS[new Date().getDay()]} ({rupees(a.usualPaise)})
              </AppText>
            </Animated.View>
          ))}
        </View>
      ) : null}

      {/* Inbox */}
      <SectionHeader n={1} title="Needs you" />
      <Card>
        {inbox.map((i, k) => (
          <ListRow key={i.label + k} icon={i.icon} iconBg={i.urgent ? pastel.dangerSoft : i.n ? pastel.sun : pastel.leafSoft} iconColor={i.urgent ? pastel.danger : i.n ? pastel.amber : pastel.leafText} title={i.label} right={<Badge tone={i.n ? (i.urgent ? 'danger' : 'sun') : 'green'} label={i.n ? String(i.n) : 'Clear'} />} onPress={() => router.push(i.path as never)} />
        ))}
      </Card>

      {/* Rooms */}
      {data.rooms.total ? (
        <>
          <SectionHeader n={2} title="Rooms tonight" action="Forecast →" onAction={() => router.push('/insights')} />
          <View className="flex-row gap-3">
            <StatTile icon="bed" label="Occupancy" value={`${data.rooms.occupancyPct}%`} sub={`${data.rooms.occupied} of ${data.rooms.sellable} sellable`} />
            <StatTile icon="swap-horizontal" tone="green" label="Arrive / leave" value={`${data.rooms.arrivals} / ${data.rooms.departures}`} sub={`${data.rooms.inHouse} in house`} onPress={() => router.push('/rooms')} />
          </View>
          <Card>
            <Segmented options={[{ value: 'stay', label: 'Who is in' }, { value: 'hk', label: 'Cleaning' }]} value={mapMode} onChange={setMapMode} />
            <View className="mt-3 gap-2">
              {floors.map((f) => (
                <View key={f} className="flex-row items-start gap-2">
                  <AppText variant="tag" tone="muted" weight="bold" style={{ width: 30, marginTop: 10 }}>{f === '—' ? '—' : `F${f}`}</AppText>
                  <View className="flex-1 flex-row flex-wrap gap-1.5">
                    {data.rooms.floorMap.filter((r) => r.floor === f).map((r) => {
                      const c = mapMode === 'stay' ? STATE_COLOR[r.state]! : HK_COLOR[r.hkStatus] ?? HK_COLOR.clean!;
                      return (
                        <PressScale key={r.id} scale={0.9} onPress={() => setRoom(r)} accessibilityRole="button" accessibilityLabel={`Room ${r.number}: ${STATE_LABEL[r.state]}, ${HK_LABEL[r.hkStatus]}`} style={{ backgroundColor: c.bg, minWidth: 48, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}>
                          <AppText variant="label" weight="bold" style={{ color: c.fg }}>{r.number}</AppText>
                        </PressScale>
                      );
                    })}
                  </View>
                </View>
              ))}
            </View>
            <View className="mt-3">
              <Legend items={mapMode === 'stay' ? Object.keys(STATE_COLOR).map((k) => ({ label: STATE_LABEL[k]!, color: STATE_COLOR[k]!.bg })) : Object.keys(HK_COLOR).map((k) => ({ label: HK_LABEL[k]!, color: HK_COLOR[k]!.bg }))} />
            </View>
          </Card>
          {data.noShowRisk.length ? (
            <Card tag="Might not come" title="Call these guests to confirm">
              {data.noShowRisk.map((r) => <ListRow key={r.id} icon="account-question-outline" iconBg={pastel.sun} iconColor={pastel.amber} title={r.guestName} subtitle={`${dateLabel(r.checkIn)} · ${r.why.join(', ')}`} right={<Badge tone={r.level === 'high' ? 'danger' : 'sun'} label={`${r.risk}%`} />} />)}
            </Card>
          ) : null}
        </>
      ) : (
        <EmptyState icon="office-building-cog-outline" title="Finish setting up" body="Add room types and floors to see the floor map." action="Open setup" onAction={() => router.push('/setup')} />
      )}

      {/* Outlets */}
      {data.outlets.length ? (
        <>
          <SectionHeader n={3} title="Outlets" />
          <Card>
            <View className="gap-3">
              {data.outlets.map((o) => (
                <View key={o.id} className="gap-1">
                  <View className="flex-row items-center gap-2">
                    <Icon name={(OUTLET_ICON[o.type] ?? 'store-outline') as IconName} size={18} color={color.primary} />
                    <AppText weight="medium" className="flex-1">{o.name}</AppText>
                    <AppText variant="caption" tone="muted">today {rupees(o.todayPaise)}</AppText>
                  </View>
                  <Bar label="This month" value={o.mtdPaise} max={Math.max(o.targetPaise, o.mtdPaise, 1)} right={o.targetPaise ? `${rupees(o.mtdPaise)} of ${rupees(o.targetPaise)}` : rupees(o.mtdPaise)} tint={o.targetPct !== null && o.targetPct >= 100 ? pastel.leaf : pastel.blue} />
                </View>
              ))}
            </View>
          </Card>
        </>
      ) : null}

      {/* People */}
      <SectionHeader n={4} title="People on duty" action="Staff board →" onAction={() => router.push('/board')} />
      <Card>
        {data.people.total ? (
          <Donut
            parts={data.people.byDept.map((d) => ({ label: `${DEPT_LABEL[d.department] ?? d.department} (${d.present}/${d.total})`, value: d.present }))}
            center={`${data.people.present}/${data.people.total}`}
            sub="present"
          />
        ) : <AppText tone="muted">Add staff in Staff & attendance to see who is on duty.</AppText>}
        <View className="mt-3 rounded-tile bg-primary-soft p-3">
          <AppText variant="label" weight="bold">Suggested for today</AppText>
          <AppText variant="caption" tone="muted">
            Housekeeping {data.people.suggested.housekeeping} · Service {data.people.suggested.service} · Kitchen {data.people.suggested.kitchen} · Front desk {data.people.suggested.frontDesk}
          </AppText>
          {data.people.suggested.reasons.length ? <AppText variant="tag" tone="muted">{data.people.suggested.reasons.join(' · ')}</AppText> : null}
        </View>
      </Card>

      {/* Today at a glance */}
      <SectionHeader n={5} title="Today at a glance" />
      <View className="flex-row gap-3">
        <StatTile icon="phone-in-talk-outline" label="Enquiries" value={String(data.enquiriesToday.total)} sub={`${data.enquiriesToday.booked} booked · ${data.enquiriesToday.lost} lost`} onPress={() => router.push('/enquiries/stats')} />
        <StatTile icon="star-outline" tone="peach" label="Guest rating (30 d)" value={data.feedback30.average !== null ? `${data.feedback30.average}★` : '—'} sub={`${data.feedback30.count} reviews`} onPress={() => router.push('/feedback')} />
      </View>
      <View className="flex-row gap-3">
        <StatTile icon="package-variant" tone={data.stock.lowItems ? 'danger' : 'green'} label="Low stock items" value={String(data.stock.lowItems)} sub={data.stock.valueByPlace.map((v) => `${v.name} ${rupees(v.valuePaise)}`).join(' · ') || undefined} onPress={() => router.push('/stock/places')} />
        <StatTile icon="party-popper" tone="blue" label="Events today" value={String(data.eventsToday.length)} sub={data.eventsToday.map((e) => `${e.title} (${e.guests})`).join(', ') || 'None'} onPress={() => router.push('/calendar')} />
      </View>

      <SectionHeader n={6} title="Tools" />
      <View className="flex-row gap-3">
        <IconTile icon="chart-timeline-variant" label="Forecast & GST" onPress={() => router.push('/insights')} />
        <IconTile icon="weather-night" label="Night audit" onPress={() => router.push('/night-audit')} />
        <IconTile icon="timeline-text-outline" label="Activity" onPress={() => router.push('/activity')} />
      </View>
      <View className="flex-row gap-3">
        <IconTile icon="file-excel-outline" label="Excel in / out" onPress={() => router.push('/io')} />
        <IconTile icon="robot-outline" label="Claude / ChatGPT" onPress={() => router.push('/ai')} />
        <IconTile icon="domain" label="All properties" onPress={() => router.push('/group')} />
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
