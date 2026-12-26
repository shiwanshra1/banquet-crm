import { useState } from 'react';
import { View } from 'react-native';
import { DEPARTMENTS } from '@atithi/shared';
import { AppText, Badge, BigButton, Card, ChipPicker, EmptyState, ErrorBanner, KeyValue, ListRow, Pending, Screen, SectionHeader, Sheet, TextField } from '@/components';
import { color, useTheme } from '@/theme';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { invalidate, useApi } from '@/lib/store';
import { useSubmit } from '@/lib/useSubmit';
import { DEPT_LABEL, hhmm } from '@/lib/labels3';
import type { BoardRow, Outlet } from '@/lib/types3';

interface Board { date: string; board: BoardRow[]; byDept: Record<string, { total: number; in: number }>; summary: { total: number; in: number; notIn: number } }
const STATE = { in: { label: 'On duty', tone: 'green' }, left: { label: 'Left', tone: 'lavender' }, not_in: { label: 'Not in yet', tone: 'danger' }, off: { label: 'Off today', tone: 'grey' }, leave: { label: 'On leave', tone: 'blue' }, absent: { label: 'Absent', tone: 'danger' } } as const;

/** Who is in today, by department, what they are on, and their last-30-days record. No GPS — check-ins only. */
export default function StaffBoard() {
  useTheme();
  const { can } = useSession();
  const { data, error, refresh, refreshing } = useApi<Board>('/v1/team/board');
  const { data: ol } = useApi<{ outlets: Outlet[] }>('/v1/org/outlets');
  const [open, setOpen] = useState<(BoardRow & { pin: string }) | null>(null);
  const { run, busy, fields } = useSubmit();
  const save = async () => {
    if (!open) return;
    const ok = await run(() => api.patch(`/v1/team/staff/${open.id}`, { department: open.department, outletId: open.outletId, assignment: open.assignment }), 'Saved');
    if (ok && open.pin) await run(() => api.put(`/v1/team/staff/${open.id}/pin`, { pin: open.pin }), 'PIN set');
    if (ok) {
      invalidate('/v1/team', '/v1/command');
      setOpen(null);
    }
  };
  if (!data) return <Screen title="Who is in today"><Pending error={error} onRetry={refresh} shape={['heading', 'list', 'heading', 'list']} /></Screen>;
  const depts = Object.keys(data.byDept);
  const outlets = ol?.outlets.filter((o) => o.active) ?? [];
  return (
    <Screen title="Who is in today" subtitle={`${data.summary.in} on duty · ${data.summary.notIn} not in yet · ${data.summary.total} staff`} onRefresh={refresh} refreshing={refreshing}>
      <ErrorBanner error={error} onRetry={refresh} />
      {!data.board.length ? <EmptyState icon="account-hard-hat-outline" title="No staff yet" body="Add staff in Staff & attendance, or import them from Excel." /> : depts.map((d) => (
        <View key={d} className="gap-2">
          <SectionHeader title={`${DEPT_LABEL[d] ?? d} · ${data.byDept[d]!.in}/${data.byDept[d]!.total}`} />
          <Card>
            {data.board.filter((b) => b.department === d).map((b) => (
              <ListRow
                key={b.id}
                icon={b.state === 'in' ? 'account-check' : b.state === 'not_in' ? 'account-alert-outline' : 'account-outline'}
                iconBg={b.state === 'in' ? color.successSoft : b.state === 'not_in' ? color.dangerSoft : color.primarySoft}
                iconColor={b.state === 'in' ? color.success : b.state === 'not_in' ? color.danger : color.primary}
                title={b.name}
                subtitle={[b.title, b.assignment, b.shift ? `shift ${b.shift}` : '', b.inAt ? `in ${hhmm(b.inAt)}` : '', b.outAt ? `out ${hhmm(b.outAt)}` : '', b.openTasks ? `${b.openTasks} tasks open` : ''].filter(Boolean).join(' · ')}
                right={<Badge tone={STATE[b.state].tone} label={STATE[b.state].label} />}
                onPress={can('hrms.manage') ? () => setOpen({ ...b, pin: '' }) : undefined}
              />
            ))}
          </Card>
        </View>
      ))}
      <AppText variant="caption" tone="muted" className="text-center">Based on check-ins in the app. No location tracking.</AppText>

      <Sheet visible={!!open} onClose={() => setOpen(null)} title={open?.name}>
        {open ? (
          <>
            <Card tag="Last 30 days">
              <KeyValue k="Days present" v={String(open.last30.daysPresent)} />
              <KeyValue k="Tasks done" v={String(open.last30.tasksDone)} />
              <KeyValue k="Enquiries logged" v={String(open.last30.enquiries)} />
              <KeyValue k="Done today" v={String(open.doneToday)} />
            </Card>
            <ChipPicker label="Department" options={DEPARTMENTS.map((x) => ({ value: x, label: DEPT_LABEL[x] ?? x }))} value={open.department} onChange={(v) => setOpen({ ...open, department: v })} scroll />
            {outlets.length ? <ChipPicker label="Outlet" options={outlets.map((o) => ({ value: o.id, label: o.name }))} value={open.outletId ?? undefined} onChange={(v) => setOpen({ ...open, outletId: open.outletId === v ? null : v })} scroll /> : null}
            <TextField label="Working on today" value={open.assignment} onChangeText={(v) => setOpen({ ...open, assignment: v })} placeholder="Floor 2 rooms, banquet setup…" />
            <TextField label="Set a 4-digit PIN (shared phone)" value={open.pin} onChangeText={(v) => setOpen({ ...open, pin: v.replace(/\D/g, '').slice(0, 4) })} keyboardType="number-pad" secureTextEntry maxLength={4} hint="They use it to switch on the front-desk phone" error={fields.pin} />
            <BigButton icon="content-save-outline" label="Save" onPress={save} loading={busy} />
          </>
        ) : null}
      </Sheet>
    </Screen>
  );
}
