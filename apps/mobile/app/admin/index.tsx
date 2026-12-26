import { View } from 'react-native';
import { router } from 'expo-router';
import { ROLE_LABEL, type IsoDate } from '@atithi/shared';
import { AppText, Badge, Bar, BarChart, Card, ErrorBanner, IconTile, ListRow, Pending, Screen, StatTile } from '@/components';
import { color, useTheme } from '@/theme';
import { HELP_LABEL, HELP_TONE, TYPE_LABEL, type AdminHome } from '@/lib/admin';
import { dateLabel, many } from '@/lib/format';
import { ago } from '@/lib/labels3';
import { useApi } from '@/lib/store';

/** Super admin: every property on AtithiFlow, who signs in, and who needs help. */
export default function Admin() {
  useTheme();
  const { data: d, error, refresh, refreshing } = useApi<AdminHome>('/v1/admin');
  const why = (a: AdminHome['attention'][number]) => a.why === 'waiting' ? `${many(a.waiting, 'person', 'people')} waiting to join for 2 days` : a.why === 'quiet' ? a.lastAt ? `Last used: ${ago(a.lastAt)}` : 'Never used' : 'The owner is alone, no team yet';
  return (
    <Screen title="Super admin" subtitle="All of AtithiFlow" onRefresh={refresh} refreshing={refreshing}>
      <ErrorBanner error={d ? error : null} onRetry={refresh} />
      {!d ? <Pending error={error} onRetry={refresh} shape={['tiles3', 'tiles3', 'chart', 'list']} /> : (
        <>
          <View className="flex-row gap-2">
            <StatTile icon="office-building-outline" label="Properties" value={String(d.properties.total)} sub={`${d.properties.fresh} new in 30 days`} onPress={() => router.push('/admin/properties')} />
            <StatTile icon="crown-outline" label="Owners" value={String(d.people.owners)} />
            <StatTile icon="account-group-outline" label="Team" value={String(d.people.working)} sub={`${d.people.staffRecords} on staff lists`} />
          </View>
          <View className="flex-row gap-2">
            <StatTile icon="login-variant" tone="green" label="Today" sub="opened the app" value={String(d.active.today)} onPress={() => router.push('/admin/logins')} />
            <StatTile icon="calendar-week" tone="green" label="In 7 days" sub="opened the app" value={String(d.active.week)} onPress={() => router.push('/admin/logins')} />
            <StatTile icon="lifebuoy" tone={d.help.complaints ? 'danger' : 'peach'} label="Waiting" sub="for your answer" value={String(d.help.open)} onPress={() => router.push('/admin/help')} />
          </View>
          <View className="flex-row gap-2">
            <IconTile icon="office-building-outline" label="Properties" onPress={() => router.push('/admin/properties')} testID="admin-properties" />
            <IconTile icon="login-variant" label="Who signed in" onPress={() => router.push('/admin/logins')} testID="admin-logins" />
            <IconTile icon="lifebuoy" label="Help & complaints" onPress={() => router.push('/admin/help')} testID="admin-help" />
          </View>
          {d.help.latest.length ? (
            <Card tag="Waiting for your answer">
              {d.help.latest.map((h) => <ListRow key={h.id} icon="message-alert-outline" iconBg={h.kind === 'complaint' ? color.dangerSoft : undefined} iconColor={h.kind === 'complaint' ? color.danger : undefined} title={h.message} subtitle={`${h.property} · ${ago(h.createdAt)}`} right={<Badge tone={HELP_TONE[h.kind]} label={HELP_LABEL[h.kind]} />} onPress={() => router.push('/admin/help')} />)}
            </Card>
          ) : null}
          <Card title="People who opened the app each day">
            <BarChart labels={d.days.map((x) => String(Number(x.date.slice(8))))} stacks={[{ name: 'People', values: d.days.map((x) => x.people) }]} />
            <AppText variant="caption" tone="muted">{d.active.since ? `Counted since: ${dateLabel(d.active.since as IsoDate, true)}` : 'Counting starts with the first person who opens the app.'}</AppText>
          </Card>
          <Card title="People by role" tag="Opened in 7 days / all">
            {d.roles.map((r) => <Bar key={r.role} label={ROLE_LABEL[r.role] ?? r.role} value={r.week} max={Math.max(1, r.n)} right={`${r.week} / ${r.n}`} />)}
          </Card>
          <Card title="Kinds of property">
            {d.properties.byType.map((t) => <Bar key={t.type} label={TYPE_LABEL[t.type] ?? t.type} value={t.n} max={Math.max(1, d.properties.total)} right={String(t.n)} />)}
          </Card>
          {d.attention.length ? (
            <Card tag="May need a call">
              {d.attention.map((a) => <ListRow key={a.id} icon="phone-alert-outline" iconBg={color.warningSoft} iconColor={color.warning} title={a.name} subtitle={`${a.city} · ${why(a)}`} onPress={() => router.push(`/admin/property/${a.id}`)} />)}
            </Card>
          ) : null}
          {d.people.alone ? <AppText variant="caption" tone="muted">{`${many(d.people.alone, 'person', 'people')} signed in but did not set up or join a property.`}</AppText> : null}
          <AppText variant="caption" tone="muted">You see names, roles and counts only. Guests, bills and money of a property stay private to its owner.</AppText>
        </>
      )}
    </Screen>
  );
}
