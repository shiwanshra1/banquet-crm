import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { todayIST, type IsoDate } from '@atithi/shared';
import { AppText, Badge, BigButton, Card, DateField, EmptyState, IconTile, Pending, PressScale, Screen, Sheet, TextField, TimeField } from '@/components';
import { color, useTheme } from '@/theme';
import { api } from '@/lib/api';
import { invalidate, useApi } from '@/lib/store';
import { hhmm } from '@/lib/labels3';
import { dateLabel } from '@/lib/format';
import { useSubmit } from '@/lib/useSubmit';
import type { RegisterRow } from '@/lib/types';

const ST = {
  present: { label: 'Present', tone: 'green' },
  half_day: { label: 'Half day', tone: 'sun' },
  leave: { label: 'Leave', tone: 'lavender' },
  absent: { label: 'Absent', tone: 'danger' },
} as const;

/** HR hub: today's register (tap a person to mark), kiosk code, and links to staff, shifts, payroll, tasks. */
export default function Hr() {
  useTheme();
  const [date, setDate] = useState<IsoDate>(todayIST());
  const path = `/v1/hr/attendance?date=${date}`;
  const { data, refresh, refreshing, error } = useApi<{ register: RegisterRow[] }>(path);
  const { run, busy, fields } = useSubmit();
  const [pick, setPick] = useState<RegisterRow | null>(null);
  const [note, setNote] = useState('');
  const [inTime, setIn] = useState('');
  const [outTime, setOut] = useState('');
  const open = (r: RegisterRow) => {
    setPick(r);
    setNote(r.note ?? '');
    setIn(r.checkInAt ? hhmm(r.checkInAt) : '');
    setOut(r.checkOutAt ? hhmm(r.checkOutAt) : '');
  };
  const mark = async (status: keyof typeof ST) => {
    if (!pick) return;
    const ok = await run(() => api.post('/v1/hr/attendance', { staffId: pick.staffId, date, status, note, ...(status === 'present' || status === 'half_day' ? { inTime: inTime || undefined, outTime: outTime || undefined } : {}) }), `${pick.name}: ${ST[status].label}`);
    if (ok) {
      invalidate('/v1/hr');
      setPick(null);
      setNote('');
    }
  };
  const reg = data?.register ?? [];
  const count = (s: string) => reg.filter((r) => r.status === s).length;
  return (
    <Screen title="Staff & attendance" onRefresh={refresh} refreshing={refreshing}>
      <View className="flex-row gap-2">
        <IconTile icon="cellphone-key" label="Scan or show code" onPress={() => router.push('/hr/kiosk')} />
        <IconTile icon="account-multiple-outline" label="Staff" onPress={() => router.push('/hr/staff')} />
        <IconTile icon="calendar-clock" label="Shifts" onPress={() => router.push('/hr/shifts')} />
        <IconTile icon="cash-multiple" label="Payroll" onPress={() => router.push('/hr/payroll')} />
      </View>
      <DateField label="Register for" value={date} onChange={setDate} allowPast />
      {!data ? <Pending error={error} onRetry={refresh} shape={['rows']} /> : reg.length ? (
        <Card title={dateLabel(date, true)} tag={`${count('present')} present · ${count('half_day')} half · ${count('leave')} leave · ${reg.length - count('present') - count('half_day') - count('leave') - count('absent')} not marked`}>
          {reg.map((r) => (
            <PressScale key={r.staffId} onPress={() => open(r)} scale={0.98} accessibilityRole="button" className="flex-row items-center gap-2 border-b border-border py-2" style={{ minHeight: 56 }}>
              <View className="h-10 w-10 items-center justify-center rounded-chip" style={{ backgroundColor: r.status ? color.successSoft : color.primarySoft }}>
                <AppText weight="bold" tone={r.status ? 'success' : 'primary'}>{r.name.slice(0, 1)}</AppText>
              </View>
              <View className="flex-1">
                <AppText weight="medium">{r.name}</AppText>
                <AppText variant="caption" tone="muted">
                  {r.title || 'Staff'}{r.checkInAt ? ` · in ${hhmm(r.checkInAt)}${r.checkOutAt ? ` · out ${hhmm(r.checkOutAt)}` : ''}` : ''}{r.breakMinutes ? ` · break ${Math.round(r.breakMinutes / 6) / 10} h` : ''}
                </AppText>
              </View>
              {r.lateMinutes ? <Badge tone="peach" label={`${r.lateMinutes} min late`} /> : null}
              {r.status ? <Badge tone={ST[r.status].tone} label={ST[r.status].label} /> : <Badge tone="grey" label="Not marked" />}
            </PressScale>
          ))}
        </Card>
      ) : (
        <EmptyState icon="account-group-outline" title="No staff yet" body="Add your waiters, cooks and helpers." action="Add staff" onAction={() => router.push('/hr/staff')} />
      )}
      <Sheet visible={!!pick} onClose={() => setPick(null)} title={pick?.name}>
        <View className="flex-row gap-2">
          <View className="flex-1"><TimeField label="Came in" value={inTime} onChange={setIn} error={fields.inTime} /></View>
          <View className="flex-1"><TimeField label="Went out" value={outTime} onChange={setOut} error={fields.outTime} /></View>
        </View>
        <View className="flex-row flex-wrap gap-2">
          {(Object.keys(ST) as (keyof typeof ST)[]).map((s) => (
            <View key={s} style={{ width: '47%' }}>
              <BigButton variant={s === 'present' ? 'success' : s === 'absent' ? 'danger' : 'soft'} label={ST[s].label} disabled={busy} onPress={() => void mark(s)} />
            </View>
          ))}
        </View>
        <TextField label="Note (optional)" value={note} onChangeText={setNote} placeholder="Sick leave, late by 1 hour…" />
      </Sheet>
    </Screen>
  );
}
