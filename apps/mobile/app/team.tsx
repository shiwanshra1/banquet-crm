import { useState } from 'react';
import { Share, View } from 'react-native';
import { router } from 'expo-router';
import { canAssignRole, PERMISSION_LABEL, PERMISSIONS, permissionsOf, ROLE_LABEL, rolesFor, type Permission, type Role } from '@atithi/shared';
import { AppText, Badge, BigButton, Card, ChipPicker, Divider, HoldToConfirm, Icon, ListRow, Pending, QrCode, Screen, Segmented, Sheet, Skeleton, SwitchRow, TextField } from '@/components';
import { color, useTheme } from '@/theme';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useSession } from '@/lib/session';
import { invalidate, useApi } from '@/lib/store';
import { dateLabel } from '@/lib/format';
import { useSubmit } from '@/lib/useSubmit';
import { DEPARTMENTS } from '@atithi/shared';
import { DEPT_LABEL } from '@/lib/labels3';
import type { Member3, Outlet } from '@/lib/types3';

const ROLE_HINT: Record<Role, string> = {
  owner: 'Everything, including money, team and AI access',
  manager: 'Runs the property; approves requests; no AI connector',
  sales: 'Leads, bookings, payments, enquiries',
  front_desk: 'Rooms, check-in/out, guest bills, enquiries',
  captain: 'Restaurant floor, orders, tables',
  waiter: 'Takes orders only',
  kitchen: 'Kitchen orders, events and stock — no money',
  store: 'Stock in/out, transfers, purchase orders',
  housekeeping: 'Room cleaning board and repairs',
  maintenance: 'Repair tickets',
  accounts: 'Money, GST, payroll and reports',
  hr: 'Staff, attendance, leave, payroll',
  staff: 'Their own day, tasks and check-in',
  caretaker: 'The homes you give them: guests, cleaning, repairs. No earnings',
};

type Edit = { m: Member3; role: Role; dept: string; outlets: string[] | null; custom: boolean; perms: Permission[] };

/** Who is in the team, what they can see, how new people join (code / QR / pre-approved email). */
export default function Team() {
  useTheme();
  const { org, role: myRole } = useSession();
  const { user } = useAuth();
  const [tab, setTab] = useState<'people' | 'join'>('people');
  const { data, error, refresh } = useApi<{ members: Member3[] }>('/v1/org/members');
  const { data: jc } = useApi<{ code: string; name?: string }>('/v1/org/join-code');
  const { data: pre } = useApi<{ preapproved: { email: string; role: Role; department: string; usedAt?: string }[] }>('/v1/org/preapproved');
  const { data: ol } = useApi<{ outlets: Outlet[] }>('/v1/org/outlets');
  const { run, busy, fields } = useSubmit();
  const [edit, setEdit] = useState<Edit | null>(null);
  const [newPre, setNewPre] = useState<{ email: string; role: Role; department?: string } | null>(null);
  const outlets = ol?.outlets.filter((o) => o.active) ?? [];
  const assignable = rolesFor(org?.venueType).filter((r) => myRole && canAssignRole(myRole, r));

  const shareCode = (code: string) =>
    void Share.share({ message: `Join ${org?.name} on AtithiFlow.\n1. Install the app and sign in with Google\n2. Tap “Join a property”\n3. Enter the property code: ${code}\nThe owner will approve you.` });
  const resetCode = async () => {
    if (await run(() => api.post('/v1/org/join-code/reset'), 'New code made — the old one stops working')) invalidate('/v1/org/join-code');
  };
  const save = async () => {
    if (!edit) return;
    const ok = await run(() => api.patch(`/v1/org/members/${edit.m.uid}`, { role: edit.role, department: edit.dept, outlets: edit.outlets, perms: edit.custom ? edit.perms : null }), 'Saved');
    if (ok) {
      invalidate('/v1/org/members');
      setEdit(null);
    }
  };
  const remove = async () => {
    if (!edit) return;
    if (await run(() => api.del(`/v1/org/members/${edit.m.uid}`), 'Removed — they lost access right away')) {
      invalidate('/v1/org/members');
      setEdit(null);
    }
  };
  const addPre = async () => {
    if (!newPre) return;
    if (await run(() => api.post('/v1/org/preapproved', newPre), 'They can join as soon as they sign in')) {
      invalidate('/v1/org/preapproved');
      setNewPre(null);
    }
  };
  const delPre = async (email: string) => {
    if (await run(() => api.del(`/v1/org/preapproved/${encodeURIComponent(email)}`), 'Removed')) invalidate('/v1/org/preapproved');
  };

  if (!data) return <Screen title="Team"><Pending error={error} onRetry={refresh} shape={['segments', 'list', 'buttons']} /></Screen>;
  return (
    <Screen title="Team" subtitle={`${data.members.length} people can sign in`}>
      <Segmented options={[{ value: 'people', label: 'People & roles' }, { value: 'join', label: 'How to join' }]} value={tab} onChange={setTab} />
      {tab === 'people' ? (
        <>
          <Card>
            {data.members.map((m, i) => (
              <View key={m.uid}>
                {i ? <Divider /> : null}
                <ListRow
                  icon="account-circle-outline"
                  iconBg={m.role === 'owner' ? color.surfaceMuted : undefined}
                  iconColor={m.role === 'owner' ? color.primary : undefined}
                  title={`${m.name ?? m.email ?? 'Member'}${m.uid === user?.uid ? ' (you)' : ''}`}
                  subtitle={`${m.email ?? ''}${m.department ? ` · ${DEPT_LABEL[m.department] ?? m.department}` : ''}${m.outlets ? ` · ${m.outlets.length} outlet${m.outlets.length === 1 ? '' : 's'}` : ''}${m.customPerms ? ' · custom access' : ''}`}
                  right={<Badge tone={m.role === 'owner' ? 'lavender' : 'blue'} label={ROLE_LABEL[m.role]} />}
                  onPress={m.uid === user?.uid ? undefined : () => setEdit({ m, role: m.role, dept: m.department, outlets: m.outlets, custom: m.customPerms, perms: m.perms })}
                />
              </View>
            ))}
          </Card>
          <BigButton variant="soft" icon="check-decagram-outline" label="Join requests & approvals" onPress={() => router.push('/approvals')} />
          <BigButton variant="soft" icon="account-hard-hat-outline" label="Staff board (who is in today)" onPress={() => router.push('/board')} />
        </>
      ) : (
        <>
          <Card tag="Property code" title="Staff scan or type this">
            {jc ? (
              <View className="items-center gap-2">
                <QrCode value={`atithiflow://join?code=${jc.code}`} size={200} label={`Property code ${jc.code}`} />
                <AppText variant="display" weight="bold" style={{ letterSpacing: 6 }}>{jc.code}</AppText>
                <AppText variant="caption" tone="muted" className="text-center">New staff sign in with Google, tap “Join a property” and enter this code. You approve each person before they see anything.</AppText>
                <View className="flex-row gap-2">
                  <View className="flex-1"><BigButton compact icon="share-variant" label="Share" onPress={() => shareCode(jc.code)} /></View>
                  <View className="flex-1"><BigButton compact variant="soft" icon="refresh" label="New code" onPress={resetCode} loading={busy} /></View>
                </View>
              </View>
            ) : <Pending error={error} onRetry={refresh} shape={['qr']} />}
          </Card>
          <Card tag="Skip the approval" title="Pre-approved emails" right={<BigButton compact variant="soft" icon="plus" label="Add" onPress={() => setNewPre({ email: '', role: org?.venueType === 'airbnb' ? 'caretaker' : 'staff' })} />}>
            <AppText variant="caption" tone="muted">When one of these emails signs in with Google, they join straight away with the role you chose.</AppText>
            {!pre ? <Skeleton shape={['line']} /> : null}
            {pre?.preapproved.map((p) => (
              <ListRow key={p.email} icon={p.usedAt ? 'account-check-outline' : 'email-outline'} iconBg={p.usedAt ? color.successSoft : undefined} iconColor={p.usedAt ? color.success : undefined} title={p.email} subtitle={`${ROLE_LABEL[p.role]}${p.usedAt ? ` · joined ${dateLabel(p.usedAt.slice(0, 10) as never)}` : ' · not joined yet'}`} right={!p.usedAt ? <BigButton compact variant="soft" label="Remove" onPress={() => void delPre(p.email)} /> : undefined} />
            ))}
          </Card>
        </>
      )}

      <Sheet visible={!!edit} onClose={() => setEdit(null)} title={edit ? edit.m.name ?? edit.m.email ?? 'Member' : ''}>
        {edit ? (
          <>
            <ChipPicker label="Role" options={(edit.m.role === 'owner' && myRole === 'owner' ? rolesFor(org?.venueType) : assignable).map((r) => ({ value: r, label: ROLE_LABEL[r] }))} value={edit.role} onChange={(v) => setEdit({ ...edit, role: v, perms: edit.custom ? edit.perms : [...permissionsOf(v)] })} scroll />
            <AppText variant="caption" tone="muted">{ROLE_HINT[edit.role]}</AppText>
            <ChipPicker label="Department" options={DEPARTMENTS.map((d) => ({ value: d, label: DEPT_LABEL[d] ?? d }))} value={edit.dept || undefined} onChange={(v) => setEdit({ ...edit, dept: v })} scroll />
            {outlets.length ? (
              <View className="gap-2">
                <AppText variant="label" weight="medium" tone="muted">Outlets they work in</AppText>
                <View className="flex-row flex-wrap gap-2">
                  <BigButton compact variant={edit.outlets === null ? 'primary' : 'soft'} label="All" onPress={() => setEdit({ ...edit, outlets: null })} />
                  {outlets.map((o) => {
                    const on = edit.outlets?.includes(o.id) ?? false;
                    return <BigButton key={o.id} compact variant={on ? 'primary' : 'soft'} label={o.name} onPress={() => setEdit({ ...edit, outlets: on ? (edit.outlets ?? []).filter((x) => x !== o.id) : [...(edit.outlets ?? []), o.id] })} />;
                  })}
                </View>
              </View>
            ) : null}
            {edit.role !== 'owner' ? (
              <>
                <SwitchRow title="Fine-tune what they can do" subtitle="Tick or untick single permissions" value={edit.custom} onChange={(v) => setEdit({ ...edit, custom: v, perms: v ? edit.perms : [...permissionsOf(edit.role)] })} />
                {edit.custom ? (
                  <View className="rounded-tile border border-border px-4">
                    {PERMISSIONS.filter((p) => p !== 'ai.connect').map((p) => (
                      <SwitchRow key={p} title={PERMISSION_LABEL[p]} value={edit.perms.includes(p)} onChange={(v) => setEdit({ ...edit, perms: v ? [...edit.perms, p] : edit.perms.filter((x) => x !== p) })} />
                    ))}
                  </View>
                ) : null}
              </>
            ) : null}
            <BigButton icon="content-save-outline" label="Save" onPress={save} loading={busy} />
            <HoldToConfirm label="Hold to remove from team" holdLabel="Keep holding…" icon="account-remove-outline" onConfirm={remove} />
            <View className="flex-row items-center gap-2">
              <Icon name="lightning-bolt-outline" size={16} color={color.inkMuted} />
              <AppText variant="caption" tone="muted" className="flex-1">Removal is instant: their next tap is refused.</AppText>
            </View>
          </>
        ) : null}
      </Sheet>

      <Sheet visible={!!newPre} onClose={() => setNewPre(null)} title="Pre-approve an email">
        {newPre ? (
          <>
            <TextField label="Their Google email" value={newPre.email} onChangeText={(v) => setNewPre({ ...newPre, email: v.trim() })} keyboardType="email-address" autoCapitalize="none" error={fields.email} />
            <ChipPicker label="Role" options={assignable.filter((r) => r !== 'owner').map((r) => ({ value: r, label: ROLE_LABEL[r] }))} value={newPre.role} onChange={(v) => setNewPre({ ...newPre, role: v })} scroll />
            <ChipPicker label="Department" options={DEPARTMENTS.map((d) => ({ value: d, label: DEPT_LABEL[d] ?? d }))} value={newPre.department} onChange={(v) => setNewPre({ ...newPre, department: v })} scroll />
            <BigButton icon="check" label="Pre-approve" onPress={addPre} loading={busy} disabled={!newPre.email.includes('@')} disabledReason="Enter an email" />
          </>
        ) : null}
      </Sheet>
    </Screen>
  );
}
