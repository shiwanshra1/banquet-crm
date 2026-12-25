import { useState } from 'react';
import { View } from 'react-native';
import { PAY_TYPES, ROLE_LABEL, todayIST } from '@atithi/shared';
import { AppText, Badge, BigButton, Card, ChipPicker, EmptyState, ListRow, Pending, QrCode, Screen, Sheet, SwitchRow, TextField, useToast } from '@/components';
import { api } from '@/lib/api';
import { printBadges } from '@/lib/print';
import { useSession } from '@/lib/session';
import { invalidate, useApi } from '@/lib/store';
import { formatINR, paiseToInput, rupeesToPaise } from '@/lib/format';
import { useAddParam } from '@/lib/links';
import { useSubmit } from '@/lib/useSubmit';
import type { Member, StaffOut } from '@/lib/types';

const PAY_LABEL = { monthly: 'Monthly', daily: 'Per day', hourly: 'Per hour' } as const;
type Draft = { id?: string; name: string; phone: string; title: string; payType: (typeof PAY_TYPES)[number]; rate: string; uid?: string; active: boolean };

/** Staff list. Linking a person to an app login lets them check in and see their own shifts and tasks. */
export default function Staff() {
  const { data, error, refresh } = useApi<{ staff: StaffOut[] }>('/v1/hr/staff');
  const { data: mem } = useApi<{ members: Member[] }>('/v1/org/members');
  const { org } = useSession();
  const toast = useToast();
  const { run, busy, fields } = useSubmit();
  const [d, setD] = useState<Draft | null>(null);
  const blank = (): Draft => ({ name: '', phone: '', title: '', payType: 'monthly', rate: '', active: true });
  const [badge, setBadge] = useState<{ staffId: string; name: string; title: string; code: string } | null>(null);
  const showBadge = async (id: string, fresh = false) => {
    const b = await run(() => (fresh ? api.post<NonNullable<typeof badge>>(`/v1/hr/staff/${id}/badge/new`) : api.get<NonNullable<typeof badge>>(`/v1/hr/staff/${id}/badge`)), fresh ? 'New code made. The old one stopped working.' : undefined);
    if (!b) return;
    setD(null);
    setBadge(b);
  };
  const printAll = async () => {
    const r = await run(() => api.get<{ badges: { name: string; title: string; code: string }[] }>('/v1/hr/badges'));
    if (r?.badges.length) await printBadges(org?.name ?? 'AtithiFlow', r.badges);
  };
  useAddParam(() => setD(blank()));
  const save = async () => {
    if (!d) return;
    const body = { name: d.name, phone: d.phone.replace(/\D/g, '').slice(-10), title: d.title, payType: d.payType, ratePaise: rupeesToPaise(d.rate) ?? 0, uid: d.uid, ...(d.id ? { active: d.active } : { joinedOn: todayIST() }) };
    const ok = await run(() => (d.id ? api.patch<{ stillHasLogin?: boolean }>(`/v1/hr/staff/${d.id}`, body) : api.post<{ stillHasLogin?: boolean }>('/v1/hr/staff', body)), 'Saved');
    if (ok) {
      if (ok.stillHasLogin) toast({ message: 'They can still sign in. Remove them in Logins & roles.', tone: 'error' });
      invalidate('/v1/hr');
      setD(null);
    }
  };
  if (!data) return <Screen title="Staff"><Pending error={error} onRetry={refresh} shape={['search', 'list']} /></Screen>;
  const linked = new Set(data.staff.map((s) => s.uid).filter(Boolean));
  return (
    <Screen title="Staff" subtitle={`${data.staff.filter((s) => s.active).length} active`} footer={<BigButton icon="account-plus-outline" label="Add staff" onPress={() => setD(blank())} />}>
      {data.staff.some((s) => s.active) ? <BigButton variant="secondary" icon="printer-outline" label="Print QR cards for everyone" onPress={printAll} loading={busy} testID="print-badges" /> : null}
      {data.staff.length ? (
        <Card>
          {data.staff.map((s) => (
            <ListRow
              key={s.id}
              icon={s.uid ? 'cellphone-check' : 'account-outline'}
              title={s.name}
              subtitle={`${s.title || 'Staff'} · ${PAY_LABEL[s.payType]}${s.ratePaise !== undefined ? ` ${formatINR(s.ratePaise)}` : ''}${s.uid ? ' · uses the app' : ''}`}
              right={s.active ? undefined : <Badge tone="grey" label="Left" />}
              onPress={() => setD({ id: s.id, name: s.name, phone: s.phone, title: s.title, payType: s.payType, rate: paiseToInput(s.ratePaise), uid: s.uid, active: s.active })}
            />
          ))}
        </Card>
      ) : (
        <EmptyState icon="account-group-outline" title="No staff yet" body="Add everyone who works shifts — even those without the app." />
      )}
      <Sheet visible={!!d} onClose={() => setD(null)} title={d?.id ? 'Edit staff' : 'Add staff'}>
        {d ? (
          <>
            <TextField label="Name" value={d.name} onChangeText={(v) => setD({ ...d, name: v })} error={fields.name} />
            <TextField label="Job" value={d.title} onChangeText={(v) => setD({ ...d, title: v })} placeholder="Waiter, cook, helper, captain…" />
            <TextField label="Mobile" prefix="+91" value={d.phone} onChangeText={(v) => setD({ ...d, phone: v })} keyboardType="phone-pad" error={fields.phone} />
            <ChipPicker label="Paid" options={PAY_TYPES.map((p) => ({ value: p, label: PAY_LABEL[p] }))} value={d.payType} onChange={(v) => setD({ ...d, payType: v })} />
            <TextField label={d.payType === 'monthly' ? 'Monthly salary' : d.payType === 'daily' ? 'Per day' : 'Per hour'} prefix="₹" value={d.rate} onChangeText={(v) => setD({ ...d, rate: v })} keyboardType="decimal-pad" />
            {mem?.members.length ? (
              <ChipPicker
                label="Uses the app as (for self check-in)"
                options={mem.members.filter((m) => !linked.has(m.uid) || m.uid === d.uid).map((m) => ({ value: m.uid, label: `${m.name ?? m.email ?? m.uid} · ${ROLE_LABEL[m.role]}` }))}
                value={d.uid}
                onChange={(v) => setD({ ...d, uid: v === d.uid ? undefined : v })}
                scroll
              />
            ) : null}
            <AppText variant="caption" tone="muted">Not in the list? Share the property code from Menu, Logins & roles.</AppText>
            {d.id && d.active ? <BigButton variant="soft" icon="qrcode" label="QR code for attendance" onPress={() => void showBadge(d.id!)} testID="staff-qr" /> : null}
            {d.id ? <SwitchRow title="Still working here" value={d.active} onChange={(v) => setD({ ...d, active: v })} /> : null}
            <BigButton icon="content-save-outline" label="Save" onPress={save} loading={busy} disabled={d.name.trim().length < 2} disabledReason="Enter the name" />
          </>
        ) : null}
      </Sheet>
      <Sheet visible={!!badge} onClose={() => setBadge(null)} title={badge?.name}>
        {badge ? (
          <View className="gap-4 pb-2">
            <QrCode value={badge.code} label={`QR code of ${badge.name}`} size={240} />
            <AppText tone="muted" className="text-center">Scan it on the entrance phone to check in and out.</AppText>
            <BigButton icon="printer-outline" label="Print card" onPress={() => void printBadges(org?.name ?? 'AtithiFlow', [badge])} />
            <BigButton variant="secondary" icon="refresh" label="Card lost? Make a new code" onPress={() => void showBadge(badge.staffId, true)} loading={busy} />
          </View>
        ) : null}
      </Sheet>
      <View style={{ height: 8 }} />
    </Screen>
  );
}
