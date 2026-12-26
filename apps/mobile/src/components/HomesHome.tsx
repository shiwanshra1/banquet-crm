import { useEffect, useRef } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { AppText } from './AppText';
import { Badge } from './Badge';
import { BigButton } from './BigButton';
import { Card } from './Card';
import { EmptyState, ErrorBanner, ListRow, StatTile } from './Bits';
import { SceneHeader } from './HotelScene';
import { PullScroll } from './PullScroll';
import { Pending, Skeleton } from './Skeleton';
import { color, useTheme } from '@/theme';
import { useT } from '@/i18n/context';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/store';
import { greeting } from '@/lib/format';
import { homesChanged, placeOf, STATE, stayDates, syncCalendars, type HomesToday, type HomeUnit } from '@/lib/homes';
import { useSubmit } from '@/lib/useSubmit';
import type { Waiting } from '@/lib/types';

const ORDER = { dirty: 0, cleaning: 1, repair: 2, leaving: 3, arriving: 4, staying: 5, ready: 6 } as const;

/** Home of an Airbnb property: every home, what it is doing now, and the one thing to do next. */
export function HomesHome() {
  useTheme();
  const { t } = useT();
  const { user } = useAuth();
  const { org } = useSession();
  const { run, busy } = useSubmit();
  const { data, error, refresh, refreshing } = useApi<HomesToday>('/v1/homes');
  const { data: inbox, refresh: again } = useApi<{ items: Waiting[] }>('/v1/inbox');
  const synced = useRef(false);
  useEffect(() => {
    if (!data?.boss || !data.syncDue || synced.current) return;
    synced.current = true;
    void syncCalendars().then(homesChanged).catch(() => undefined);
  }, [data]);
  const first = (user?.name ?? '').split(' ')[0];
  const c = data?.counts;
  const units = (data?.homes ?? []).flatMap((h) => h.units.map((u) => ({ ...u, homeId: h.id, title: placeOf(h.name, u.name, h.units.length === 1), caretakers: h.caretakers })))
    .sort((a, b) => Number(b.hurry) - Number(a.hurry) || Number(b.late) - Number(a.late) || ORDER[a.state] - ORDER[b.state]);
  const waits = (inbox?.items ?? []).filter((w) => w.path === '/approvals' || w.path === '/leads' || w.path === '/tasks');

  const start = async (u: HomeUnit) => {
    if (!(await run(() => api.post(`/v1/homes/units/${u.roomId}/start`), 'Cleaning started'))) return;
    homesChanged();
    router.push(`/homes/clean/${u.roomId}`);
  };
  const action = (u: HomeUnit & { homeId: string }) => {
    if (u.stay) return { icon: 'account-outline' as const, label: u.state === 'leaving' ? 'Check the guest out' : 'Guest and bill', go: () => router.push(`/homes/stay/${u.stay!.id}`) };
    if (u.state === 'dirty') return { icon: 'spray-bottle' as const, label: 'Start cleaning', go: () => void start(u) };
    if (u.state === 'cleaning') return { icon: 'check' as const, label: 'Finish cleaning', go: () => router.push(`/homes/clean/${u.roomId}`) };
    if (u.state === 'repair') return { icon: 'wrench-outline' as const, label: 'See the repair', go: () => router.push(`/homes/${u.homeId}`) };
    if (u.state === 'arriving') return { icon: 'login-variant' as const, label: 'Guest has come', go: () => router.push(`/homes/stay/${u.next!.id}`) };
    return data?.boss ? { icon: 'calendar-plus' as const, label: 'Book', go: () => router.push(`/homes/book?roomId=${u.roomId}`) } : null;
  };

  return (
    <View className="flex-1 bg-background" testID="home">
      <PullScroll contentContainerStyle={{ paddingBottom: 140 }} refreshing={refreshing} onRefresh={() => { refresh(); again(); }}>
        <SceneHeader greeting={`${t(greeting() as 'greet.morning')}${first ? `, ${first}` : ''}`} place={org ? `${org.name} · ${org.city}` : undefined} occupancy={c?.total ? c.staying / c.total : 0} bell={waits.length > 0}
          onMenu={() => router.push('/menu')} onSearch={() => router.push('/search')} onBell={() => router.push('/inbox')}>
          {c ? (
            <View className="flex-row gap-2">
              <StatTile icon="check-circle-outline" tone="green" label="Free now" value={`${c.free} / ${c.total}`} onPress={() => router.push('/homes/vacancy')} />
              <StatTile icon="account-outline" label="Staying" value={String(c.staying)} />
              <StatTile icon="broom" tone={c.toClean ? 'danger' : 'blue'} label="To clean" value={String(c.toClean)} />
            </View>
          ) : error ? null : <Skeleton shape={['tiles3']} />}
        </SceneHeader>
        <View className="gap-4 px-4 pt-4">
          <ErrorBanner error={data ? error : null} onRetry={refresh} />
          {!data ? <Pending error={error} onRetry={refresh} shape={['slips']} /> : null}
          {waits.map((w) => <Card key={w.key} onPress={() => router.push(w.path as never)}><ListRow icon="bell-outline" iconBg={color.warningSoft} iconColor={color.warning} title={w.title} /></Card>)}
          {data?.calendarProblems.map((p) => (
            <Card key={`${p.roomId}${p.site}`} onPress={() => router.push(`/homes/calendar/${p.roomId}`)}>
              <ListRow icon="calendar-alert" iconBg={color.dangerSoft} iconColor={color.danger} title={p.home} subtitle={p.problem} />
            </Card>
          ))}
          {units.map((u) => {
            const s = STATE[u.state];
            const a = action(u);
            const guest = u.stay ?? u.next;
            return (
              <Card key={u.roomId} testID={`unit-${u.roomId}`} onPress={() => router.push(`/homes/${u.homeId}`)}>
                <View className="flex-row items-start gap-2">
                  <View className="flex-1 gap-1">
                    <AppText variant="bodyLg" weight="bold" numberOfLines={2}>{u.title}</AppText>
                    {guest ? <AppText variant="caption" tone="muted">{`${u.stay ? '' : 'Next: '}${guest.guestName} · ${stayDates(guest)}`}</AppText> : <AppText variant="caption" tone="muted">Nobody booked yet</AppText>}
                    {data?.boss ? <AppText variant="caption" tone="muted">{u.caretakers.length ? `Caretaker: ${u.caretakers.join(', ')}` : 'No caretaker yet'}</AppText> : null}
                  </View>
                  <Badge tone={s.tone} icon={s.icon} label={s.label} />
                </View>
                {u.hurry || u.late || u.repairs || guest?.needsDetails ? (
                  <View className="mt-2 flex-row flex-wrap gap-2">
                    {u.hurry ? <Badge tone="danger" icon="clock-alert-outline" label="Guest comes today, not ready" /> : null}
                    {u.late ? <Badge tone="danger" icon="clock-alert-outline" label="Past check-out" /> : null}
                    {u.repairs ? <Badge tone="sun" icon="wrench-outline" label={u.repairs === 1 ? '1 repair' : `${u.repairs} repairs`} /> : null}
                    {guest?.needsDetails ? <Badge tone="sun" icon="pencil-outline" label="Add guest name and amount" /> : null}
                  </View>
                ) : null}
                {a ? <View className="mt-2"><BigButton compact variant={u.state === 'ready' || u.state === 'staying' ? 'soft' : 'primary'} icon={a.icon} label={a.label} onPress={a.go} loading={busy && u.state === 'dirty'} testID={`do-${u.roomId}`} /></View> : null}
              </Card>
            );
          })}
          {data && !units.length ? (
            data.boss ? <EmptyState icon="home-plus-outline" title="Add your first home" body="A flat, a villa, or single rooms you let on Airbnb." action="Add a home" onAction={() => router.push('/homes/edit')} />
              : <EmptyState icon="home-account" title="No home given to you yet" body="Ask the owner to choose you as caretaker of a home." />
          ) : null}
          {data?.toBuy.length ? (
            <Card tag="Things to buy">
              {data.toBuy.map((b) => (
                <ListRow key={b.id} icon="cart-outline" title={b.what} subtitle={`${b.home}${b.by ? ` · ${b.by}` : ''}`}
                  right={<BigButton compact variant="soft" icon="check" label="Bought" onPress={() => void run(() => api.post(`/v1/homes/bought/${b.id}`), 'Marked as bought').then(homesChanged)} />} />
              ))}
            </Card>
          ) : null}
        </View>
      </PullScroll>
    </View>
  );
}
