import { useState } from 'react';
import { View } from 'react-native';
import { addDays, todayIST, type IsoDate } from '@atithi/shared';
import { AppText, BigButton, Card, ChipPicker, DateField, EmptyState, HoldToConfirm, ListRow, Pending, Screen, Sheet, TextField, TimeField, useToast } from '@/components';
import { api } from '@/lib/api';
import { invalidate, useApi } from '@/lib/store';
import { dateLabel, SLOT_LABEL } from '@/lib/format';
import { useSubmit } from '@/lib/useSubmit';
import type { Booking, ShiftOut, StaffOut } from '@/lib/types';

const PRESETS = [
  { value: '07:00-15:00', label: 'Morning 7–3' },
  { value: '11:00-16:00', label: 'Lunch 11–4' },
  { value: '16:00-23:59', label: 'Evening 4–12' },
] as const;

/** One week of shifts. Assign many people to an event shift in one go. */
export default function Shifts() {
  const [from, setFrom] = useState<IsoDate>(todayIST());
  const to = addDays(from, 6);
  const { data, error, refresh } = useApi<{ shifts: ShiftOut[] }>(`/v1/hr/shifts?from=${from}&to=${to}`);
  const { data: st } = useApi<{ staff: StaffOut[] }>('/v1/hr/staff');
  const { data: ev } = useApi<{ bookings: Booking[] }>(`/v1/bookings?from=${from}&to=${to}`);
  const { run, busy } = useSubmit();
  const toast = useToast();
  const [add, setAdd] = useState<{ date: IsoDate; people: string[]; preset: string; start: string; end: string; bookingId?: string; note: string } | null>(null);
  const [del, setDel] = useState<ShiftOut | null>(null);
  const save = async () => {
    if (!add) return;
    const [start, end] = add.preset ? add.preset.split('-') : [add.start, add.end];
    const ok = await run(() => api.post<{ warnings?: string[] }>('/v1/hr/shifts', { shifts: add.people.map((staffId) => ({ staffId, date: add.date, startTime: start, endTime: end, bookingId: add.bookingId, roleNote: add.note })) }), `${add.people.length} shift${add.people.length > 1 ? 's' : ''} added`);
    if (ok) {
      invalidate('/v1/hr');
      if (ok.warnings?.length) toast({ message: ok.warnings.join(' '), icon: 'alert-outline' });
      setAdd(null);
    }
  };
  const remove = async () => {
    if (!del) return;
    const ok = await run(() => api.del(`/v1/hr/shifts/${del.id}`), 'Shift removed');
    if (ok) {
      invalidate('/v1/hr');
      setDel(null);
    }
  };
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const active = (st?.staff ?? []).filter((s) => s.active);
  return (
    <Screen title="Shifts" subtitle={`${dateLabel(from)} – ${dateLabel(to)}`} footer={<BigButton icon="calendar-plus" label="Add shift" onPress={() => setAdd({ date: from, people: [], preset: PRESETS[2].value, start: '', end: '', note: '' })} disabled={!active.length} disabledReason="Add staff first" />}>
      <DateField label="Week starting" value={from} onChange={setFrom} allowPast />
      {!data ? <Pending error={error} onRetry={refresh} shape={['list']} /> : data.shifts.length ? (
        days.map((d) => {
          const list = data.shifts.filter((s) => s.date === d);
          return list.length ? (
            <Card key={d} title={dateLabel(d)} tag={`${list.length} on duty`}>
              {list.map((s) => (
                <ListRow key={s.id} icon="clock-outline" title={`${s.staffName} · ${s.startTime}–${s.endTime}`} subtitle={[s.bookingTitle, s.roleNote].filter(Boolean).join(' · ') || undefined} onPress={() => setDel(s)} />
              ))}
            </Card>
          ) : null;
        })
      ) : (
        <EmptyState icon="calendar-clock" title="No shifts this week" body="Plan who works which event." />
      )}
      <Sheet visible={!!add} onClose={() => setAdd(null)} title="Add shift">
        {add ? (
          <>
            <DateField label="Date" value={add.date} onChange={(d) => setAdd({ ...add, date: d })} />
            <ChipPicker label="Time" options={[...PRESETS, { value: '', label: 'Custom' }]} value={add.preset} onChange={(v) => setAdd({ ...add, preset: v })} scroll />
            {!add.preset ? (
              <View className="flex-row gap-2">
                <View className="flex-1"><TimeField label="Start" value={add.start} onChange={(v) => setAdd({ ...add, start: v })} /></View>
                <View className="flex-1"><TimeField label="End" value={add.end} onChange={(v) => setAdd({ ...add, end: v })} /></View>
              </View>
            ) : null}
            {(ev?.bookings ?? []).some((b) => b.date === add.date) ? (
              <ChipPicker label="For event" options={(ev?.bookings ?? []).filter((b) => b.date === add.date).map((b) => ({ value: b.id, label: `${b.title.slice(0, 24)} · ${SLOT_LABEL[b.slot]}` }))} value={add.bookingId} onChange={(v) => setAdd({ ...add, bookingId: v === add.bookingId ? undefined : v })} scroll />
            ) : null}
            <AppText variant="label" weight="medium" tone="muted">Who ({add.people.length} picked)</AppText>
            <View className="flex-row flex-wrap gap-2">
              {active.map((s) => {
                const on = add.people.includes(s.id);
                return (
                  <View key={s.id}>
                    <BigButton compact variant={on ? 'primary' : 'secondary'} icon={on ? 'check' : undefined} label={s.name} onPress={() => setAdd({ ...add, people: on ? add.people.filter((p) => p !== s.id) : [...add.people, s.id] })} />
                  </View>
                );
              })}
            </View>
            <TextField label="Duty (optional)" value={add.note} onChangeText={(v) => setAdd({ ...add, note: v })} placeholder="Starters counter, parking…" />
            <BigButton icon="content-save-outline" label="Save shifts" onPress={save} loading={busy} disabled={!add.people.length} disabledReason="Pick at least one person" />
          </>
        ) : null}
      </Sheet>
      <Sheet visible={!!del} onClose={() => setDel(null)} title={del ? `${del.staffName} · ${del.startTime}–${del.endTime}` : ''}>
        <HoldToConfirm label="Hold to remove shift" holdLabel="Keep holding…" icon="calendar-remove" onConfirm={remove} />
      </Sheet>
    </Screen>
  );
}
