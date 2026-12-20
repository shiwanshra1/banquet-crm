import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { todayIST, type IsoDate } from '@atithi/shared';
import { AppText, Badge, BigButton, Card, DateField, EmptyState, IconTile, Loading, PressScale, Screen, Sheet, TextField } from '@/components';
import { pastel } from '@/theme';
import { api } from '@/lib/api';
import { invalidate, useApi } from '@/lib/store';
import { dateLabel } from '@/lib/format';
import { useSubmit } from '@/lib/useSubmit';
import type { RegisterRow } from '@/lib/types';

const ST = {
  present: { label: 'Present', tone: 'green' },
  half_day: { label: 'Half day', tone: 'sun' },
  leave: { label: 'Leave', tone: 'lavender' },
  absent: { label: 'Absent', tone: 'danger' },
} as const;
const time = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '');

/** HR hub: today's register (tap a person to mark), kiosk code, and links to staff, shifts, payroll, tasks. */
export default function Hr() {
  const [date, setDate] = useState<IsoDate>(todayIST());
  const path = `/v1/hr/attendance?date=${date}`;
  const { data, refresh, refreshing } = useApi<{ register: RegisterRow[] }>(path);
  const { run } = useSubmit();
  const [pick, setPick] = useState<RegisterRow | null>(null);
  const [note, setNote] = useState('');
  const mark = async (status: keyof typeof ST) => {
    if (!pick) return;
    const ok = await run(() => api.post('/v1/hr/attendance', { staffId: pick.staffId, date, status, note }), `${pick.name}: ${ST[status].label}`);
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
      <View className="flex-row gap-3">
        <IconTile icon="qrcode-scan" label="Attendance code" onPress={() => router.push('/hr/kiosk')} />
        <IconTile icon="account-multiple-outline" label="Staff" onPress={() => router.push('/hr/staff')} />
        <IconTile icon="calendar-clock" label="Shifts" onPress={() => router.push('/hr/shifts')} />
      </View>
      <View className="flex-row gap-3">
        <IconTile icon="cash-multiple" label="Payroll" onPress={() => router.push('/hr/payroll')} />
        <IconTile icon="checkbox-marked-outline" label="Tasks" onPress={() => router.push('/tasks')} />
      </View>
      <DateField label="Register for" value={date} onChange={setDate} allowPast />
      {!data ? <Loading /> : reg.length ? (
        <Card title={dateLabel(date, true)} tag={`${count('present')} present · ${count('half_day')} half · ${count('leave')} leave · ${reg.length - count('present') - count('half_day') - count('leave') - count('absent')} not marked`}>
          {reg.map((r) => (
            <PressScale key={r.staffId} onPress={() => setPick(r)} scale={0.98} accessibilityRole="button" className="flex-row items-center gap-3 border-b border-border py-3" style={{ minHeight: 56 }}>
              <View className="h-10 w-10 items-center justify-center rounded-chip" style={{ backgroundColor: r.status ? pastel.leafSoft : pastel.blueSoft }}>
                <AppText weight="bold" tone={r.status ? 'success' : 'primary'}>{r.name.slice(0, 1)}</AppText>
              </View>
              <View className="flex-1">
                <AppText weight="medium">{r.name}</AppText>
                <AppText variant="caption" tone="muted">
                  {r.title || 'Staff'}{r.checkInAt && r.method === 'kiosk' ? ` · in ${time(r.checkInAt)}${r.checkOutAt ? ` · out ${time(r.checkOutAt)}` : ''}` : ''}
                </AppText>
              </View>
              {r.status ? <Badge tone={ST[r.status].tone} label={ST[r.status].label} /> : <Badge tone="grey" label="Not marked" />}
            </PressScale>
          ))}
        </Card>
      ) : (
        <EmptyState icon="account-group-outline" title="No staff yet" body="Add your waiters, cooks and helpers." action="Add staff" onAction={() => router.push('/hr/staff')} />
      )}
      <Sheet visible={!!pick} onClose={() => setPick(null)} title={pick?.name}>
        <View className="flex-row flex-wrap gap-3">
          {(Object.keys(ST) as (keyof typeof ST)[]).map((s) => (
            <View key={s} style={{ width: '47%' }}>
              <BigButton variant={s === 'present' ? 'success' : s === 'absent' ? 'danger' : 'soft'} label={ST[s].label} onPress={() => void mark(s)} />
            </View>
          ))}
        </View>
        <TextField label="Note (optional)" value={note} onChangeText={setNote} placeholder="Sick leave, late by 1 hour…" />
      </Sheet>
    </Screen>
  );
}
