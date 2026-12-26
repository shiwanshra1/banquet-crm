import { useLocalSearchParams } from 'expo-router';
import { ROLE_LABEL, type IsoDate, type Role } from '@atithi/shared';
import { AppText, Badge, BigButton, Card, KeyValue, ListRow, Pending, Screen } from '@/components';
import { useTheme } from '@/theme';
import { HELP_LABEL, HELP_TONE, TYPE_LABEL, type AdminHelp } from '@/lib/admin';
import { dateLabel, many } from '@/lib/format';
import { ago } from '@/lib/labels3';
import { callPhone } from '@/lib/links';
import { useApi } from '@/lib/store';

interface One {
  property: { id: string; name: string; city: string; type: string; phone?: string; createdAt: string };
  people: { name?: string; email?: string; role: Role; joinedAt: string; lastAt?: string; days: number }[];
  used: { leads: number; bookings: number; stays: number; orders: number; changes: number }; help: AdminHelp[];
}

/** One property: its people, when each last opened the app, and how much it is used. */
export default function Property() {
  useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: d, error, refresh, refreshing } = useApi<One>(`/v1/admin/properties/${id}`);
  if (!d) return <Screen title="Property"><Pending error={error} onRetry={refresh} shape={['kv', 'list']} /></Screen>;
  const p = d.property;
  return (
    <Screen title={p.name} subtitle={`${TYPE_LABEL[p.type] ?? p.type} · ${p.city}`} onRefresh={refresh} refreshing={refreshing} footer={p.phone ? <BigButton icon="phone-outline" label="Call the property" onPress={() => callPhone(p.phone)} /> : null}>
      <Card title="Used in the last 30 days">
        <KeyValue k="New leads" v={String(d.used.leads)} />
        <KeyValue k="Event bookings" v={String(d.used.bookings)} />
        <KeyValue k="Room and home stays" v={String(d.used.stays)} />
        <KeyValue k="Cafe orders" v={String(d.used.orders)} />
        <KeyValue k="All changes" v={String(d.used.changes)} bold />
        <AppText variant="caption" tone="muted">{`Joined AtithiFlow: ${dateLabel(p.createdAt.slice(0, 10) as IsoDate, true)}`}</AppText>
      </Card>
      <Card tag={many(d.people.length, 'person', 'people')}>
        {d.people.map((x, i) => <ListRow key={i} icon={x.role === 'owner' ? 'crown-outline' : 'account-outline'} title={x.name ?? x.email ?? 'Someone'} subtitle={`${ROLE_LABEL[x.role] ?? x.role}${x.email ? ` · ${x.email}` : ''}`} right={<AppText variant="caption" tone="muted">{x.lastAt ? ago(x.lastAt) : 'Not yet'}</AppText>} />)}
      </Card>
      {d.help.length ? <Card tag="Help & complaints">{d.help.map((h) => <ListRow key={h.id} icon="message-outline" title={h.message} subtitle={`${h.name ?? h.email ?? 'Someone'} · ${ago(h.createdAt)}`} right={<Badge tone={HELP_TONE[h.kind]} label={HELP_LABEL[h.kind]} />} />)}</Card> : null}
    </Screen>
  );
}
