import { useState } from 'react';
import { View } from 'react-native';
import { ROLE_LABEL, rolesFor, type Role } from '@atithi/shared';
import { AppText, Badge, BigButton, Card, ChipPicker, EmptyState, ErrorBanner, Icon, ListRow, Pending, Screen, Segmented, Sheet, TextField } from '@/components';
import { color, useTheme } from '@/theme';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { invalidate, useApi } from '@/lib/store';
import { formatINR, readable } from '@/lib/format';
import { useSubmit } from '@/lib/useSubmit';
import { ago, APPROVAL_ICON, APPROVAL_LABEL, DEPT_LABEL } from '@/lib/labels3';
import type { Approval, JoinReq, Outlet } from '@/lib/types3';
import type { IconName } from '@/components';

/** One inbox for everything that needs the owner's yes: discounts, petty cash, leave, advances, POs, people joining. */
export default function Approvals() {
  useTheme();
  const { org } = useSession();
  const [tab, setTab] = useState<'pending' | 'approved' | 'rejected'>('pending');
  const { data, error, refresh, refreshing } = useApi<{ approvals: Approval[]; pendingJoins: number }>(`/v1/team/approvals?status=${tab}`);
  const { data: joins } = useApi<{ requests: JoinReq[] }>(tab === 'pending' ? '/v1/org/join-requests' : null);
  const { data: ol } = useApi<{ outlets: Outlet[] }>('/v1/org/outlets');
  const { run, busy } = useSubmit();
  const [open, setOpen] = useState<Approval | null>(null);
  const [note, setNote] = useState('');
  const [join, setJoin] = useState<(JoinReq & { pick: Role; outlets: string[] | null }) | null>(null);
  const after = () => invalidate('/v1/team', '/v1/org', '/v1/command', '/v1/stock', '/v1/cafe', '/v1/hr');

  const decide = async (a: Approval, approve: boolean) => {
    if (await run(() => api.post(`/v1/team/approvals/${a.id}/decide`, { approve, note }), approve ? 'Approved' : 'Rejected')) {
      after();
      setOpen(null);
      setNote('');
    }
  };
  const decideJoin = async (approve: boolean) => {
    if (!join) return;
    if (await run(() => api.post(`/v1/org/join-requests/${join.id}/decide`, { approve, role: join.pick, outlets: join.outlets }), approve ? `${join.name ?? 'They'} can now sign in` : 'Request declined')) {
      after();
      setJoin(null);
    }
  };
  const outlets = ol?.outlets.filter((o) => o.active) ?? [];
  const pendingJoins = joins?.requests ?? [];
  return (
    <Screen title="Approvals" subtitle="Everything waiting for your yes" onRefresh={refresh} refreshing={refreshing}>
      <Segmented options={[{ value: 'pending', label: `Waiting${data && tab === 'pending' ? ` (${data.approvals.length + pendingJoins.length})` : ''}` }, { value: 'approved', label: 'Approved' }, { value: 'rejected', label: 'Rejected' }]} value={tab} onChange={setTab} />
      <ErrorBanner error={data ? error : null} onRetry={refresh} />
      {tab === 'pending' && pendingJoins.length ? (
        <Card tag="People" title="Want to join your team">
          {pendingJoins.map((j) => (
            <ListRow key={j.id} icon="account-plus-outline" iconBg={color.surfaceMuted} iconColor={color.primary} title={j.name ?? j.email ?? 'Someone'} subtitle={`${j.email ?? ''} · asks for ${ROLE_LABEL[j.role]}${j.department ? ` · ${DEPT_LABEL[j.department] ?? j.department}` : ''} · ${ago(j.createdAt)}`} onPress={() => setJoin({ ...j, pick: j.role, outlets: null })} />
          ))}
        </Card>
      ) : null}
      {!data ? <Pending error={error} onRetry={refresh} shape={['list']} /> : !data.approvals.length && !(tab === 'pending' && pendingJoins.length) ? (
        <EmptyState icon="check-all" title={tab === 'pending' ? 'All clear' : 'Nothing here yet'} body={tab === 'pending' ? 'Discounts above the limit, petty cash, leave, advances and purchase orders show here.' : undefined} />
      ) : data.approvals.length ? (
        <Card>
          {data.approvals.map((a) => (
            <ListRow
              key={a.id}
              icon={(APPROVAL_ICON[a.kind] ?? 'check-decagram-outline') as IconName}
              iconBg={tab === 'pending' ? color.warningSoft : tab === 'approved' ? color.successSoft : color.dangerSoft}
              iconColor={tab === 'pending' ? color.warning : tab === 'approved' ? color.success : color.danger}
              title={readable(a.title)}
              subtitle={`${APPROVAL_LABEL[a.kind] ?? a.kind} · ${a.requestedBy ?? 'Someone'} · ${ago(a.requestedAt)}`}
              right={a.amountPaise ? <AppText weight="bold" tabular>{formatINR(a.amountPaise)}</AppText> : undefined}
              onPress={tab === 'pending' ? () => setOpen(a) : undefined}
            />
          ))}
        </Card>
      ) : null}

      <Sheet visible={!!open} onClose={() => setOpen(null)} title={open ? readable(open.title) : undefined}>
        {open ? (
          <>
            <View className="flex-row gap-2">
              <Badge tone="sun" icon={(APPROVAL_ICON[open.kind] ?? 'check') as IconName} label={APPROVAL_LABEL[open.kind] ?? open.kind} />
              {open.amountPaise ? <Badge tone="blue" label={formatINR(open.amountPaise)} /> : null}
            </View>
            <AppText tone="muted">Asked by {open.requestedBy ?? 'someone'} · {ago(open.requestedAt)}</AppText>
            <TextField label="Note (optional)" value={note} onChangeText={setNote} />
            <View className="flex-row gap-2">
              <View className="flex-1"><BigButton variant="danger" icon="close" label="Reject" onPress={() => void decide(open, false)} loading={busy} /></View>
              <View className="flex-1"><BigButton variant="success" icon="check" label="Approve" onPress={() => void decide(open, true)} loading={busy} /></View>
            </View>
          </>
        ) : null}
      </Sheet>

      <Sheet visible={!!join} onClose={() => setJoin(null)} title={join ? `${join.name ?? join.email ?? 'Someone'} wants to join` : ''}>
        {join ? (
          <>
            <AppText tone="muted">{join.email}{join.note ? ` · “${join.note}”` : ''}</AppText>
            <ChipPicker label="Give them this role" options={rolesFor(org?.venueType).filter((r) => r !== 'owner').map((r) => ({ value: r, label: ROLE_LABEL[r] }))} value={join.pick} onChange={(v) => setJoin({ ...join, pick: v })} scroll />
            {outlets.length ? (
              <View className="gap-2">
                <AppText variant="label" weight="medium" tone="muted">Which outlets can they work in?</AppText>
                <View className="flex-row flex-wrap gap-2">
                  <BigButton compact variant={join.outlets === null ? 'primary' : 'soft'} label="All" onPress={() => setJoin({ ...join, outlets: null })} />
                  {outlets.map((o) => {
                    const on = join.outlets?.includes(o.id) ?? false;
                    return <BigButton key={o.id} compact variant={on ? 'primary' : 'soft'} label={o.name} onPress={() => setJoin({ ...join, outlets: on ? (join.outlets ?? []).filter((x) => x !== o.id) : [...(join.outlets ?? []), o.id] })} />;
                  })}
                </View>
              </View>
            ) : null}
            <View className="flex-row items-center gap-2 rounded-tile bg-primary-soft px-4 py-2">
              <Icon name="shield-check-outline" size={20} color={color.primary} />
              <AppText variant="caption" className="flex-1">You can change their role or remove them any time in Team. Removal works instantly.</AppText>
            </View>
            <View className="flex-row gap-2">
              <View className="flex-1"><BigButton variant="danger" icon="close" label="Decline" onPress={() => void decideJoin(false)} loading={busy} /></View>
              <View className="flex-1"><BigButton variant="success" icon="check" label="Let them in" onPress={() => void decideJoin(true)} loading={busy} /></View>
            </View>
          </>
        ) : null}
      </Sheet>
    </Screen>
  );
}
