import { useState } from 'react';
import { router } from 'expo-router';
import { ROLE_LABEL, ROLES, type Role } from '@atithi/shared';
import { AppText, Card, ChipPicker, EmptyState, ErrorBanner, ListRow, Pending, Screen } from '@/components';
import { useTheme } from '@/theme';
import { many } from '@/lib/format';
import { ago } from '@/lib/labels3';
import { useApi } from '@/lib/store';

interface Row { name?: string; email?: string; role: Role; orgId: string; property: string; lastAt: string; days: number; opens: number }

/** Who opened the app in the last 30 days, latest first, by role. */
export default function Logins() {
  useTheme();
  const [role, setRole] = useState<Role | 'all'>('all');
  const { data, error, refresh, refreshing } = useApi<{ logins: Row[] }>(`/v1/admin/logins${role === 'all' ? '' : `?role=${role}`}`);
  return (
    <Screen title="Who signed in" subtitle="Last 30 days" onRefresh={refresh} refreshing={refreshing}>
      <ChipPicker options={[{ value: 'all' as Role | 'all', label: 'Everyone', icon: 'account-group-outline' }, ...ROLES.map((r) => ({ value: r, label: ROLE_LABEL[r] }))]} value={role} onChange={setRole} />
      <ErrorBanner error={data ? error : null} onRetry={refresh} />
      {!data ? <Pending error={error} onRetry={refresh} shape={['list']} /> : !data.logins.length ? <EmptyState icon="login-variant" title="Nobody yet" body="Counting starts with the first person who opens the app." /> : (
        <Card tag={many(data.logins.length, 'person', 'people')}>
          {data.logins.map((l, i) => <ListRow key={i} icon={l.role === 'owner' ? 'crown-outline' : 'account-outline'} title={l.name ?? l.email ?? 'Someone'} subtitle={`${ROLE_LABEL[l.role] ?? l.role} · ${l.property} · ${many(l.days, 'day')}`} right={<AppText variant="caption" tone="muted">{ago(l.lastAt)}</AppText>} onPress={() => router.push(`/admin/property/${l.orgId}`)} />)}
        </Card>
      )}
    </Screen>
  );
}
