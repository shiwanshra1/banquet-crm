import { useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { addDays, EXPENSE_CATEGORIES, GATE_KINDS, todayIST, type IsoDate } from '@atithi/shared';
import { AppText, Badge, BigButton, Card, ChipPicker, DateField, EmptyState, HoldToConfirm, ListRow, Pending, Screen, Segmented, Sheet, Skeleton, TextField } from '@/components';
import { color, useTheme } from '@/theme';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { invalidate, useApi } from '@/lib/store';
import { dateLabel, formatINR, rupeesToPaise, readable } from '@/lib/format';
import { useSubmit } from '@/lib/useSubmit';
import { useToast } from '@/components/Toast';
import { ago, DEPT_LABEL, EXPENSE_LABEL, hhmm } from '@/lib/labels3';

type Tab = 'handover' | 'cash' | 'gate' | 'leave';
interface Note { id: string; department: string; note: string; cashPaise: number | null; createdAt: string; byName: string | null }
interface Expense { id: string; category: string; amountPaise: number; paidTo: string; note: string; method: string; status: string; spentOn: string; byName: string | null }
interface Gate { id: string; kind: string; name: string; phone: string | null; purpose: string; meeting: string; inAt: string; outAt: string | null }
interface Leave { id: string; staffId: string; name: string; fromDate: string; toDate: string; kind: string; reason: string; status: string }
interface Advance { id: string; name: string; amountPaise: number; deductMonth: string; note: string; status: string }
const GATE_LABEL: Record<string, string> = { visitor: 'Visitor', vendor: 'Vendor', delivery: 'Delivery', contractor: 'Contractor', interview: 'Interview', other: 'Other' };
const LEAVE_WORD: Record<string, string> = { pending: 'Waiting', approved: 'Approved', rejected: 'Not approved', cancelled: 'Cancelled' };
const STATUS_TONE: Record<string, 'sun' | 'green' | 'danger' | 'grey'> = { pending: 'sun', approved: 'green', rejected: 'danger', cancelled: 'grey' };

/** Day-to-day registers in one place: shift handover, petty cash, gate register, leave & advances. */
export default function Logs() {
  const params = useLocalSearchParams<{ tab?: Tab }>();
  const { can } = useSession();
  const [tab, setTab] = useState<Tab>(params.tab ?? 'handover');
  const tabs = [
    { value: 'handover' as const, label: 'Handover' },
    ...(can('money.view') || can('inventory.manage') || can('rooms.manage') || can('hrms.manage') ? [{ value: 'cash' as const, label: 'Petty cash' }] : []),
    { value: 'gate' as const, label: 'Gate' },
    ...(can('hrms.manage') || can('self.service') ? [{ value: 'leave' as const, label: 'Leave' }] : []),
  ];
  return (
    <Screen title="Registers" subtitle="Handover, petty cash, gate, leave">
      <Segmented options={tabs} value={tab} onChange={setTab} />
      {tab === 'handover' ? <Handover /> : tab === 'cash' ? <PettyCash /> : tab === 'gate' ? <GateLog /> : <LeaveTab />}
    </Screen>
  );
}

function Handover() {
  const { data, error, refresh } = useApi<{ notes: Note[] }>('/v1/team/handover');
  const [form, setForm] = useState<{ department?: string; note: string; cash: string } | null>(null);
  const { run, busy, fields } = useSubmit();
  const save = async () => {
    if (!form) return;
    if (await run(() => api.post('/v1/team/handover', { department: form.department ?? '', note: form.note, cashPaise: rupeesToPaise(form.cash) }), 'Handed over')) {
      invalidate('/v1/team/handover');
      setForm(null);
    }
  };
  return (
    <>
      <BigButton icon="swap-horizontal" label="Write a handover note" onPress={() => setForm({ note: '', cash: '' })} />
      {!data ? <Pending error={error} onRetry={refresh} shape={['list']} /> : !data.notes.length ? <EmptyState icon="swap-horizontal" title="No handover notes" body="At the end of a shift, write what the next person must know." /> : (
        <Card>
          {data.notes.map((n) => (
            <View key={n.id} className="gap-1 py-2">
              <View className="flex-row items-center gap-2">
                <AppText weight="bold" className="flex-1">{n.byName ?? 'Someone'}{n.department ? ` · ${DEPT_LABEL[n.department] ?? n.department}` : ''}</AppText>
                <AppText variant="caption" tone="muted">{ago(n.createdAt)}</AppText>
              </View>
              <AppText>{n.note}</AppText>
              {n.cashPaise !== null ? <Badge tone="green" icon="cash" label={`Cash handed ${formatINR(n.cashPaise)}`} /> : null}
            </View>
          ))}
        </Card>
      )}
      <Sheet visible={!!form} onClose={() => setForm(null)} title="Shift handover">
        {form ? (
          <>
            <ChipPicker label="Department" options={Object.keys(DEPT_LABEL).map((d) => ({ value: d, label: DEPT_LABEL[d]! }))} value={form.department} onChange={(v) => setForm({ ...form, department: v })} scroll />
            <TextField label="What the next shift must know" value={form.note} onChangeText={(v) => setForm({ ...form, note: v })} multiline placeholder="Room 204 wants late checkout. Banquet AC remote with security…" error={fields.note} />
            <TextField label="Cash handed over (optional)" prefix="₹" value={form.cash} onChangeText={(v) => setForm({ ...form, cash: v })} keyboardType="decimal-pad" />
            <BigButton icon="send-outline" label="Save" onPress={save} loading={busy} disabled={form.note.trim().length < 2} disabledReason="Write a note" />
          </>
        ) : null}
      </Sheet>
    </>
  );
}

function PettyCash() {
  useTheme();
  const { can } = useSession();
  const { data, loading } = useApi<{ expenses: Expense[] }>(can('money.view') || can('approvals.manage') ? `/v1/team/expenses?from=${addDays(todayIST(), -30)}` : null);
  const [form, setForm] = useState<{ category?: string; amount: string; paidTo: string; note: string; method: string; spentOn: IsoDate } | null>(null);
  const { run, busy, fields } = useSubmit();
  const toast = useToast();
  const save = async () => {
    if (!form) return;
    const r = await run(() => api.post<{ status: string }>('/v1/team/expenses', { category: form.category, amountPaise: rupeesToPaise(form.amount), paidTo: form.paidTo, note: form.note, method: form.method, spentOn: form.spentOn }));
    if (r) {
      invalidate('/v1/team', '/v1/command');
      setForm(null);
      toast({ message: r.status === 'pending' ? 'Above the limit — sent for approval' : 'Saved' });
    }
  };
  const total = data?.expenses.filter((e) => e.status === 'approved').reduce((s, e) => s + e.amountPaise, 0) ?? 0;
  return (
    <>
      <BigButton icon="cash-minus" label="Record petty cash" onPress={() => setForm({ amount: '', paidTo: '', note: '', method: 'cash', spentOn: todayIST() })} />
      {data ? (
        <Card tag="Last 30 days" title={formatINR(total)}>
          {data.expenses.length ? data.expenses.map((e) => (
            <ListRow key={e.id} icon="cash" iconBg={color.warningSoft} iconColor={color.warning} title={`${EXPENSE_LABEL[e.category] ?? e.category} · ${formatINR(e.amountPaise)}`} subtitle={`${e.paidTo || e.note || '—'} · ${dateLabel(e.spentOn as IsoDate)} · ${e.byName ?? ''}`} right={<Badge tone={STATUS_TONE[e.status] ?? 'grey'} label={e.status === 'pending' ? 'Waiting' : e.status === 'approved' ? 'OK' : 'Rejected'} />} />
          )) : <AppText tone="muted">Nothing spent yet.</AppText>}
        </Card>
      ) : loading ? <Skeleton shape={['list']} /> : null}
      <Sheet visible={!!form} onClose={() => setForm(null)} title="Petty cash">
        {form ? (
          <>
            <ChipPicker label="For" options={EXPENSE_CATEGORIES.map((c) => ({ value: c, label: EXPENSE_LABEL[c] ?? c }))} value={form.category} onChange={(v) => setForm({ ...form, category: v })} scroll error={fields.category} />
            <View className="flex-row gap-2">
              <View className="flex-1"><TextField label="Amount" prefix="₹" value={form.amount} onChangeText={(v) => setForm({ ...form, amount: v })} keyboardType="decimal-pad" error={fields.amountPaise} /></View>
              <View className="flex-1"><TextField label="Paid to" value={form.paidTo} onChangeText={(v) => setForm({ ...form, paidTo: v })} /></View>
            </View>
            <ChipPicker options={[{ value: 'cash', label: 'Cash' }, { value: 'upi', label: 'UPI' }, { value: 'card', label: 'Card' }, { value: 'bank', label: 'Bank' }]} value={form.method} onChange={(v) => setForm({ ...form, method: v })} />
            <DateField label="Spent on" value={form.spentOn} onChange={(d) => setForm({ ...form, spentOn: d })} allowPast />
            <TextField label="Note" value={form.note} onChangeText={(v) => setForm({ ...form, note: v })} />
            <BigButton icon="content-save-outline" label="Save" onPress={save} loading={busy} disabled={!form.category || !rupeesToPaise(form.amount)} disabledReason="Pick a category and amount" />
          </>
        ) : null}
      </Sheet>
    </>
  );
}

function GateLog() {
  useTheme();
  const { data, error, refresh } = useApi<{ entries: Gate[] }>('/v1/hotel/gate');
  const [form, setForm] = useState<{ kind: string; name: string; phone: string; purpose: string; meeting: string } | null>(null);
  const { run, busy, fields } = useSubmit();
  const save = async () => {
    if (!form) return;
    if (await run(() => api.post('/v1/hotel/gate', { ...form, phone: form.phone.replace(/\D/g, '').slice(-10) || undefined }), 'Entry saved')) {
      invalidate('/v1/hotel/gate');
      setForm(null);
    }
  };
  const out = async (g: Gate) => {
    if (await run(() => api.post(`/v1/hotel/gate/${g.id}/out`), `${g.name} left`)) invalidate('/v1/hotel/gate');
  };
  const inside = data?.entries.filter((e) => !e.outAt) ?? [];
  return (
    <>
      <BigButton icon="gate" label="New entry" onPress={() => setForm({ kind: 'visitor', name: '', phone: '', purpose: '', meeting: '' })} />
      {!data ? <Pending error={error} onRetry={refresh} shape={['list']} /> : !data.entries.length ? <EmptyState icon="gate" title="No one at the gate today" /> : (
        <Card tag={`${inside.length} inside now`}>
          {data.entries.map((g) => (
            <ListRow key={g.id} icon={g.outAt ? 'exit-run' : 'account-arrow-right-outline'} iconBg={g.outAt ? color.primarySoft : color.successSoft} iconColor={g.outAt ? color.primary : color.success}
              title={`${g.name} · ${GATE_LABEL[g.kind] ?? g.kind}`} subtitle={`${g.purpose || '—'}${g.meeting ? ` · to meet ${g.meeting}` : ''} · in ${hhmm(g.inAt)}${g.outAt ? ` · out ${hhmm(g.outAt)}` : ''}`}
              right={!g.outAt ? <BigButton compact variant="soft" label="Out" onPress={() => void out(g)} /> : undefined} />
          ))}
        </Card>
      )}
      <Sheet visible={!!form} onClose={() => setForm(null)} title="Gate entry">
        {form ? (
          <>
            <ChipPicker options={GATE_KINDS.map((k) => ({ value: k, label: GATE_LABEL[k] ?? k }))} value={form.kind} onChange={(v) => setForm({ ...form, kind: v })} scroll />
            <TextField label="Name" value={form.name} onChangeText={(v) => setForm({ ...form, name: v })} error={fields.name} />
            <TextField label="Mobile" prefix="+91" value={form.phone} onChangeText={(v) => setForm({ ...form, phone: v })} keyboardType="phone-pad" error={fields.phone} />
            <View className="flex-row gap-2">
              <View className="flex-1"><TextField label="Purpose" value={form.purpose} onChangeText={(v) => setForm({ ...form, purpose: v })} /></View>
              <View className="flex-1"><TextField label="To meet" value={form.meeting} onChangeText={(v) => setForm({ ...form, meeting: v })} /></View>
            </View>
            <BigButton icon="content-save-outline" label="Save" onPress={save} loading={busy} disabled={form.name.trim().length < 2} disabledReason="Enter the name" />
          </>
        ) : null}
      </Sheet>
    </>
  );
}

function LeaveTab() {
  const { can } = useSession();
  const { data, error, refresh } = useApi<{ leave: Leave[] }>('/v1/team/leave');
  const { data: adv } = useApi<{ advances: Advance[] }>(can('hrms.manage') ? '/v1/team/advances' : null);
  const { data: staff } = useApi<{ staff: { id: string; name: string }[] }>(can('hrms.manage') ? '/v1/hr/staff' : null);
  const [form, setForm] = useState<{ staffId?: string; fromDate: IsoDate; toDate: IsoDate; kind: string; reason: string } | null>(null);
  const [advance, setAdvance] = useState<{ staffId?: string; amount: string; month: string; note: string } | null>(null);
  const { run, busy, fields } = useSubmit();
  const saveLeave = async () => {
    if (!form) return;
    if (await run(() => api.post('/v1/team/leave', form), 'Leave request sent')) {
      invalidate('/v1/team');
      setForm(null);
    }
  };
  const saveAdvance = async () => {
    if (!advance) return;
    if (await run(() => api.post('/v1/team/advances', { staffId: advance.staffId, amountPaise: rupeesToPaise(advance.amount), deductMonth: advance.month, note: advance.note }), 'Advance sent for approval')) {
      invalidate('/v1/team');
      setAdvance(null);
    }
  };
  const nextMonth = addDays(todayIST(), 31).slice(0, 7);
  const [leave, setLeave] = useState<Leave | null>(null);
  const cancelLeave = async () => {
    if (leave && (await run(() => api.del(`/v1/team/leave/${leave.id}`), 'Leave cancelled'))) {
      invalidate('/v1/team', '/v1/hr');
      setLeave(null);
    }
  };
  return (
    <>
      <View className="flex-row gap-2">
        <View className="flex-1"><BigButton compact icon="beach" label="Ask for leave" onPress={() => setForm({ fromDate: addDays(todayIST(), 1), toDate: addDays(todayIST(), 1), kind: 'casual', reason: '' })} /></View>
        {can('hrms.manage') ? <View className="flex-1"><BigButton compact variant="soft" icon="cash-fast" label="Salary advance" onPress={() => setAdvance({ amount: '', month: nextMonth, note: '' })} /></View> : null}
      </View>
      {!data ? <Pending error={error} onRetry={refresh} shape={['list']} /> : (
        <Card tag="Leave">
          {data.leave.length ? data.leave.map((l) => <ListRow key={l.id} icon="beach" title={`${l.name} · ${l.kind}`} subtitle={`${dateLabel(l.fromDate as IsoDate)} → ${dateLabel(l.toDate as IsoDate)}${l.reason ? ` · ${l.reason}` : ''}`} right={<Badge tone={STATUS_TONE[l.status] ?? 'grey'} label={LEAVE_WORD[l.status] ?? l.status} />} onPress={(l.status === 'pending' || l.status === 'approved') && l.toDate >= todayIST() ? () => setLeave(l) : undefined} />) : <AppText tone="muted">No leave requests.</AppText>}
        </Card>
      )}
      {adv?.advances.length ? (
        <Card tag="Salary advances">
          {adv.advances.map((a) => <ListRow key={a.id} icon="cash-fast" title={`${a.name} · ${formatINR(a.amountPaise)}`} subtitle={`Cut from salary · ${readable(a.deductMonth)}${a.note ? ` · ${a.note}` : ''}`} right={<Badge tone={STATUS_TONE[a.status] ?? 'grey'} label={LEAVE_WORD[a.status] ?? a.status} />} />)}
        </Card>
      ) : null}
      <Sheet visible={!!leave} onClose={() => setLeave(null)} title={leave ? `${leave.name} · ${leave.kind}` : ''}>
        {leave ? (
          <>
            <AppText>{`${dateLabel(leave.fromDate as IsoDate)} → ${dateLabel(leave.toDate as IsoDate)}`}</AppText>
            <HoldToConfirm label="Hold to cancel this leave" holdLabel="Keep holding…" icon="close-circle-outline" onConfirm={() => void cancelLeave()} />
          </>
        ) : null}
      </Sheet>
      <Sheet visible={!!form} onClose={() => setForm(null)} title="Leave request">
        {form ? (
          <>
            {staff?.staff.length ? <ChipPicker label="For" options={staff.staff.map((s) => ({ value: s.id, label: s.name }))} value={form.staffId} onChange={(v) => setForm({ ...form, staffId: v })} scroll /> : null}
            <View className="flex-row gap-2">
              <View className="flex-1"><DateField label="From" value={form.fromDate} onChange={(d) => setForm({ ...form, fromDate: d, toDate: form.toDate < d ? d : form.toDate })} /></View>
              <View className="flex-1"><DateField label="To" value={form.toDate} onChange={(d) => setForm({ ...form, toDate: d })} error={fields.toDate} /></View>
            </View>
            <ChipPicker options={[{ value: 'casual', label: 'Casual' }, { value: 'sick', label: 'Sick' }, { value: 'unpaid', label: 'Unpaid' }, { value: 'other', label: 'Other' }]} value={form.kind} onChange={(v) => setForm({ ...form, kind: v })} />
            <TextField label="Reason" value={form.reason} onChangeText={(v) => setForm({ ...form, reason: v })} />
            <BigButton icon="send-outline" label="Send for approval" onPress={saveLeave} loading={busy} />
          </>
        ) : null}
      </Sheet>
      <Sheet visible={!!advance} onClose={() => setAdvance(null)} title="Salary advance">
        {advance ? (
          <>
            <ChipPicker label="Staff" options={(staff?.staff ?? []).map((s) => ({ value: s.id, label: s.name }))} value={advance.staffId} onChange={(v) => setAdvance({ ...advance, staffId: v })} scroll error={fields.staffId} />
            <View className="flex-row gap-2">
              <View className="flex-1"><TextField label="Amount" prefix="₹" value={advance.amount} onChangeText={(v) => setAdvance({ ...advance, amount: v })} keyboardType="decimal-pad" /></View>
              <View className="flex-1"><TextField label="Cut from (YYYY-MM)" value={advance.month} onChangeText={(v) => setAdvance({ ...advance, month: v })} error={fields.deductMonth} /></View>
            </View>
            <TextField label="Note" value={advance.note} onChangeText={(v) => setAdvance({ ...advance, note: v })} />
            <BigButton icon="send-outline" label="Send for approval" onPress={saveAdvance} loading={busy} disabled={!advance.staffId || !rupeesToPaise(advance.amount)} disabledReason="Pick staff and amount" />
          </>
        ) : null}
      </Sheet>
    </>
  );
}
