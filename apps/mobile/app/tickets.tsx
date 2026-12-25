import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { TICKET_KINDS } from '@atithi/shared';
import { AppText, Badge, BigButton, Card, ChipPicker, EmptyState, ErrorBanner, ListRow, Pending, Screen, Segmented, Sheet, SwitchRow, TextField } from '@/components';
import { color, useTheme } from '@/theme';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { invalidate, useApi } from '@/lib/store';
import { useAddParam } from '@/lib/links';
import { useSubmit } from '@/lib/useSubmit';
import { ago, TICKET_ICON, TICKET_LABEL } from '@/lib/labels3';
import type { Ticket } from '@/lib/types3';
import type { Room } from '@/lib/types';
import type { IconName } from '@/components';

type Form = { kind: string; title: string; detail: string; roomId?: string; location: string; priority: string; assignedStaffId?: string; blockRoom: boolean };
const STATUS_TONE = { open: 'sun', in_progress: 'blue', done: 'green', cancelled: 'grey' } as const;
const STATUS_LABEL = { open: 'Open', in_progress: 'Working', done: 'Done', cancelled: 'Cancelled' } as const;

/** Repairs, complaints, incidents, lost & found. A broken room can be blocked from sale until fixed. */
export default function Tickets() {
  useTheme();
  const params = useLocalSearchParams<{ roomId?: string }>();
  const { can } = useSession();
  const [tab, setTab] = useState<'open' | 'closed'>('open');
  const { data, error, refresh, refreshing } = useApi<{ tickets: Ticket[] }>(`/v1/hotel/tickets?status=${tab}`);
  const { data: rm } = useApi<{ rooms: Room[] }>('/v1/rooms');
  const { data: ps } = useApi<{ staff: { id: string; name: string; department: string }[] }>('/v1/team/pin-staff');
  const [form, setForm] = useState<Form | null>(null);
  const [open, setOpen] = useState<Ticket | null>(null);
  const [resolution, setResolution] = useState('');
  const { run, busy, fields } = useSubmit();
  const after = () => invalidate('/v1/hotel', '/v1/command', '/v1/rooms');

  useAddParam(() => setForm({ kind: 'maintenance', title: '', detail: '', location: '', priority: 'normal', blockRoom: false }));
  useEffect(() => {
    if (params.roomId) setForm({ kind: 'maintenance', title: '', detail: '', roomId: params.roomId, location: '', priority: 'normal', blockRoom: false });
  }, [params.roomId]);

  const save = async () => {
    if (!form) return;
    if (await run(() => api.post('/v1/hotel/tickets', form), 'Reported')) {
      after();
      setForm(null);
    }
  };
  const update = async (t: Ticket, body: Record<string, unknown>, ok: string) => {
    if (await run(() => api.patch(`/v1/hotel/tickets/${t.id}`, body), ok)) {
      after();
      setOpen(null);
    }
  };
  const rooms = rm?.rooms ?? [];
  const staff = ps?.staff ?? [];
  return (
    <Screen title="Repairs" onRefresh={refresh} refreshing={refreshing} footer={<BigButton icon="wrench-outline" label="Report something" onPress={() => setForm({ kind: 'maintenance', title: '', detail: '', location: '', priority: 'normal', blockRoom: false })} />}>
      <Segmented options={[{ value: 'open', label: 'Open' }, { value: 'closed', label: 'Closed' }]} value={tab} onChange={setTab} />
      <ErrorBanner error={data ? error : null} onRetry={refresh} />
      {!data ? <Pending error={error} onRetry={refresh} shape={['list']} /> : !data.tickets.length ? <EmptyState icon="hammer-wrench" title={tab === 'open' ? 'Nothing broken' : 'No closed tickets yet'} /> : (
        <Card>
          {data.tickets.map((t) => (
            <ListRow
              key={t.id}
              icon={(TICKET_ICON[t.kind] ?? 'wrench-outline') as IconName}
              iconBg={t.priority === 'urgent' ? color.dangerSoft : color.primarySoft}
              iconColor={t.priority === 'urgent' ? color.danger : color.primary}
              title={`${t.roomNumber ? `Room ${t.roomNumber} · ` : t.location ? `${t.location} · ` : ''}${t.title}`}
              subtitle={`${TICKET_LABEL[t.kind] ?? t.kind} · ${t.byName || 'someone'} · ${ago(t.createdAt)}${t.assignedName ? ` · ${t.assignedName}` : ''}${t.roomBlocked ? ' · room blocked' : ''}`}
              right={<Badge tone={STATUS_TONE[t.status as keyof typeof STATUS_TONE] ?? 'grey'} label={t.priority === 'urgent' && t.status === 'open' ? 'Urgent' : STATUS_LABEL[t.status as keyof typeof STATUS_LABEL] ?? t.status} />}
              onPress={() => { setOpen(t); setResolution(t.resolution); }}
            />
          ))}
        </Card>
      )}

      <Sheet visible={!!form} onClose={() => setForm(null)} title="Report something">
        {form ? (
          <>
            <ChipPicker options={TICKET_KINDS.map((k) => ({ value: k, label: TICKET_LABEL[k] ?? k }))} value={form.kind} onChange={(v) => setForm({ ...form, kind: v })} />
            <TextField label="What is wrong?" value={form.title} onChangeText={(v) => setForm({ ...form, title: v })} placeholder="AC not cooling" error={fields.title} />
            <ChipPicker label="Room (optional)" options={rooms.map((r) => ({ value: r.id, label: r.number }))} value={form.roomId} onChange={(v) => setForm({ ...form, roomId: form.roomId === v ? undefined : v })} scroll />
            {!form.roomId ? <TextField label="Or where" value={form.location} onChangeText={(v) => setForm({ ...form, location: v })} placeholder="Lobby, kitchen, lawn…" /> : null}
            <TextField label="Details" value={form.detail} onChangeText={(v) => setForm({ ...form, detail: v })} multiline />
            <ChipPicker label="How urgent?" options={[{ value: 'low', label: 'Can wait' }, { value: 'normal', label: 'Normal' }, { value: 'urgent', label: 'Urgent' }]} value={form.priority} onChange={(v) => setForm({ ...form, priority: v })} />
            {staff.length ? <ChipPicker label="Give it to" options={staff.map((s) => ({ value: s.id, label: s.name }))} value={form.assignedStaffId} onChange={(v) => setForm({ ...form, assignedStaffId: v })} scroll /> : null}
            {form.roomId && form.kind === 'maintenance' ? <SwitchRow title="Block this room from sale" subtitle="Out of order until the repair is done" value={form.blockRoom} onChange={(v) => setForm({ ...form, blockRoom: v })} /> : null}
            <BigButton icon="send-outline" label="Report" onPress={save} loading={busy} disabled={form.title.trim().length < 3} disabledReason="Say what is wrong" />
          </>
        ) : null}
      </Sheet>

      <Sheet visible={!!open} onClose={() => setOpen(null)} title={open?.title}>
        {open ? (
          <>
            {open.detail ? <AppText tone="muted">{open.detail}</AppText> : null}
            <View className="flex-row flex-wrap gap-2">
              <Badge tone="blue" label={TICKET_LABEL[open.kind] ?? open.kind} />
              {open.roomNumber ? <Badge tone="lavender" label={`Room ${open.roomNumber}`} /> : null}
              {open.roomBlocked ? <Badge tone="danger" label="Room blocked" /> : null}
            </View>
            {open.status === 'open' || open.status === 'in_progress' ? (
              <>
                {staff.length && can('maintenance.use') ? <ChipPicker label="Assigned to" options={staff.map((s) => ({ value: s.id, label: s.name }))} value={open.assignedStaffId} onChange={(v) => void update(open, { assignedStaffId: v }, 'Assigned')} scroll /> : null}
                {open.status === 'open' ? <BigButton variant="soft" icon="progress-wrench" label="Started working" onPress={() => void update(open, { status: 'in_progress' }, 'Updated')} loading={busy} /> : null}
                <TextField label="What was done" value={resolution} onChangeText={setResolution} />
                <BigButton variant="success" icon="check" label={open.roomBlocked ? 'Done — room goes to cleaning' : 'Mark done'} onPress={() => void update(open, { status: 'done', resolution }, 'Closed')} loading={busy} />
              </>
            ) : open.resolution ? <AppText>Fix: {open.resolution}</AppText> : null}
          </>
        ) : null}
      </Sheet>
    </Screen>
  );
}
