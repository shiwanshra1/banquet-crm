import { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { DEPARTMENTS, ROLE_LABEL, ROLES, type Role } from '@atithi/shared';
import { AppText, Badge, BigButton, Card, ChipPicker, ListRow, Screen, Segmented, TextField } from '@/components';
import { color, useTheme } from '@/theme';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { invalidate, useApi } from '@/lib/store';
import { useSubmit } from '@/lib/useSubmit';
import { ago, DEPT_LABEL } from '@/lib/labels3';

interface MyReq { id: string; orgId: string; orgName: string; role: Role; status: string; createdAt: string }

/** Join a property: with its property code (owner approves) or a one-time invite code. */
export default function Join() {
  useTheme();
  const params = useLocalSearchParams<{ code?: string }>();
  const [mode, setMode] = useState<'property' | 'invite'>('property');
  const [code, setCode] = useState((params.code ?? '').toUpperCase());
  const [role, setRole] = useState<Role>('staff');
  const [dept, setDept] = useState<string>();
  const [note, setNote] = useState('');
  const { reload, switchOrg } = useSession();
  const { run, busy, fields } = useSubmit();
  const { data: mine } = useApi<{ requests: MyReq[] }>('/v1/orgs/join-requests');
  const [err, setErr] = useState<string>();

  const enter = async (orgId: string) => {
    switchOrg(orgId);
    await reload();
    router.replace('/');
  };
  const request = async () => {
    if (!/^[A-Z0-9]{6,8}$/.test(code)) return setErr('The property code has 6–8 letters or numbers');
    setErr(undefined);
    const r = await run(() => api.post<{ status: 'approved' | 'pending'; orgId?: string; orgName: string }>('/v1/orgs/join-request', { code, role, department: dept, note }));
    if (!r) return;
    if (r.status === 'approved' && r.orgId) await enter(r.orgId);
    else invalidate('/v1/orgs/join-requests');
  };
  const invite = async () => {
    if (!/^[A-Z0-9]{6}$/.test(code)) return setErr('The invite code has 6 letters or numbers');
    setErr(undefined);
    const r = await run(() => api.post<{ orgId: string }>('/v1/orgs/join', { code }), 'Welcome to the team!');
    if (r) await enter(r.orgId);
  };
  const cancel = async (id: string) => {
    if (await run(() => api.del(`/v1/orgs/join-requests/${id}`), 'Request cancelled')) invalidate('/v1/orgs/join-requests');
  };
  const pending = mine?.requests.filter((r) => r.status === 'pending') ?? [];
  const approved = mine?.requests.find((r) => r.status === 'approved');

  return (
    <Screen title="Join a property" footer={<BigButton icon="account-plus-outline" label={mode === 'property' ? 'Ask to join' : 'Join'} onPress={mode === 'property' ? request : invite} loading={busy} />}>
      {approved ? (
        <Card quiet title={`You're in: ${approved.orgName}`}>
          <BigButton variant="success" icon="arrow-right" label="Open" onPress={() => void enter(approved.orgId)} />
        </Card>
      ) : null}
      {pending.length ? (
        <Card tag="Waiting" title="Your requests">
          {pending.map((r) => (
            <ListRow key={r.id} icon="clock-outline" iconBg={color.warningSoft} iconColor={color.warning} title={r.orgName} subtitle={`${ROLE_LABEL[r.role]} · sent ${ago(r.createdAt)} · the owner will approve`} right={<Badge tone="sun" label="Pending" />} onPress={() => void cancel(r.id)} />
          ))}
          <AppText variant="caption" tone="muted">Pull down to check again. Tap a request to cancel it.</AppText>
        </Card>
      ) : null}
      <Segmented options={[{ value: 'property', label: 'Property code' }, { value: 'invite', label: 'Invite code' }]} value={mode} onChange={setMode} />
      <Card quiet>
        <AppText tone="muted">
          {mode === 'property' ? 'Ask the owner or manager for the property code (or scan their QR). They approve you, then you can start.' : 'Have a one-time invite code from your manager? It lets you in straight away.'}
        </AppText>
      </Card>
      <TextField label={mode === 'property' ? 'Property code' : 'Invite code'} value={code} onChangeText={(v) => setCode(v.toUpperCase().replace(/[^A-Z0-9]/g, ''))} maxLength={8} autoCapitalize="characters" placeholder="ABC234" style={{ fontSize: 28, letterSpacing: 8, fontFamily: 'NotoSans-Bold' }} error={err ?? fields.code} />
      {mode === 'property' ? (
        <>
          <ChipPicker label="I work as" options={ROLES.filter((r) => r !== 'owner').map((r) => ({ value: r, label: ROLE_LABEL[r] }))} value={role} onChange={setRole} scroll />
          <ChipPicker label="Department" options={DEPARTMENTS.map((d) => ({ value: d, label: DEPT_LABEL[d] ?? d }))} value={dept} onChange={setDept} scroll />
          <TextField label="Note for the owner (optional)" value={note} onChangeText={setNote} placeholder="e.g. Ramesh, new waiter from Monday" />
        </>
      ) : null}
      <View className="h-2" />
    </Screen>
  );
}
