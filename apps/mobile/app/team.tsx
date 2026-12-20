import { useState } from 'react';
import { Share, View } from 'react-native';
import { ROLE_LABEL, ROLES, type Role } from '@atithi/shared';
import { AppText, Badge, BigButton, Card, ChipPicker, Divider, HoldToConfirm, ListRow, Loading, Screen, Sheet } from '@/components';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useSession } from '@/lib/session';
import { invalidate, useApi } from '@/lib/store';
import { dateLabel } from '@/lib/format';
import { useSubmit } from '@/lib/useSubmit';
import type { Member } from '@/lib/types';

const ROLE_HINT: Record<Role, string> = {
  owner: 'Everything, including money and team',
  sales: 'Leads, bookings, payments',
  kitchen: 'Events and stock — no money',
  hr: 'Staff and guest lists (HR tools in Phase 2)',
  staff: 'Events and guest check-in',
};

export default function Team() {
  const { org } = useSession();
  const { user } = useAuth();
  const { data } = useApi<{ members: Member[] }>('/v1/org/members');
  const { data: inv } = useApi<{ invites: { code: string; role: Role; expiresAt: string }[] }>('/v1/org/invites');
  const { run, busy } = useSubmit();
  const [role, setRole] = useState<Exclude<Role, 'owner'>>('sales');
  const [edit, setEdit] = useState<Member | null>(null);
  const [newRole, setNewRole] = useState<Role>('sales');

  const share = (code: string, r: Role) =>
    void Share.share({ message: `Join ${org?.name} on AtithiFlow as ${ROLE_LABEL[r]}.\n1. Install the app\n2. Sign in\n3. Tap "Join with a team code" and enter: ${code}\n(The code works once, for 7 days.)` });
  const invite = async () => {
    const r = await run(() => api.post<{ code: string; role: Role }>('/v1/org/invites', { role }));
    if (r) {
      invalidate('/v1/org/invites');
      share(r.code, r.role);
    }
  };
  const changeRole = async () => {
    if (!edit) return;
    const ok = await run(() => api.patch(`/v1/org/members/${edit.uid}`, { role: newRole }), 'Role changed');
    if (ok) {
      invalidate('/v1/org/members');
      setEdit(null);
    }
  };
  const remove = async () => {
    if (!edit) return;
    const ok = await run(() => api.del(`/v1/org/members/${edit.uid}`), 'Removed from team');
    if (ok) {
      invalidate('/v1/org/members');
      setEdit(null);
    }
  };
  if (!data) return <Screen title="Team"><Loading /></Screen>;
  return (
    <Screen title="Team" subtitle={`${data.members.length} people`}>
      <Card title="Invite someone" green>
        <View className="gap-3">
          <ChipPicker options={ROLES.filter((r) => r !== 'owner').map((r) => ({ value: r as Exclude<Role, 'owner'>, label: ROLE_LABEL[r] }))} value={role} onChange={setRole} />
          <AppText variant="caption" tone="muted">{ROLE_HINT[role]}</AppText>
          <BigButton icon="share-variant" label="Create code & share" onPress={invite} loading={busy} />
        </View>
      </Card>
      {inv?.invites.length ? (
        <Card title="Open codes">
          {inv.invites.map((i) => (
            <ListRow key={i.code} icon="ticket-confirmation-outline" title={i.code} subtitle={`${ROLE_LABEL[i.role]} · until ${dateLabel(i.expiresAt.slice(0, 10) as never)}`} onPress={() => share(i.code, i.role)} />
          ))}
        </Card>
      ) : null}
      <Card title="Members">
        {data.members.map((m, i) => (
          <View key={m.uid}>
            {i ? <Divider /> : null}
            <ListRow icon="account-circle-outline" title={`${m.name ?? m.email ?? m.uid}${m.uid === user?.uid ? ' (you)' : ''}`} subtitle={m.email} right={<Badge tone={m.role === 'owner' ? 'lavender' : 'blue'} label={ROLE_LABEL[m.role]} />} onPress={() => { setEdit(m); setNewRole(m.role); }} />
          </View>
        ))}
      </Card>
      <Sheet visible={!!edit} onClose={() => setEdit(null)} title={edit?.name ?? 'Member'}>
        <ChipPicker label="Role" options={ROLES.map((r) => ({ value: r, label: ROLE_LABEL[r] }))} value={newRole} onChange={setNewRole} />
        <AppText variant="caption" tone="muted">{ROLE_HINT[newRole]}</AppText>
        <BigButton icon="content-save-outline" label="Save role" onPress={changeRole} loading={busy} />
        <HoldToConfirm label="Hold to remove from team" holdLabel="Keep holding…" icon="account-remove-outline" onConfirm={remove} />
      </Sheet>
    </Screen>
  );
}
