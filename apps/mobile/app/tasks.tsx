import { useState } from 'react';
import { View } from 'react-native';
import { todayIST, type IsoDate } from '@atithi/shared';
import { AppText, BigButton, ChipPicker, DateField, EmptyState, Icon, Pending, PressScale, Screen, Segmented, Sheet, TextField, useToast } from '@/components';
import { color, useTheme } from '@/theme';
import { api, ApiFail } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { useSession } from '@/lib/session';
import { invalidate, useApi } from '@/lib/store';
import { dateLabel } from '@/lib/format';
import { useSubmit } from '@/lib/useSubmit';
import type { StaffOut, TaskOut } from '@/lib/types';

/** To-do list for the team. Staff see their own; managers see and assign everyone's. Tap the circle to finish. */
export default function Tasks() {
  useTheme();
  const { can } = useSession();
  const manager = can('hrms.manage') || can('crm.manage');
  const [status, setStatus] = useState<'open' | 'done'>('open');
  const path = `/v1/hr/tasks?status=${status}`;
  const { data, error, refresh } = useApi<{ tasks: TaskOut[] }>(path);
  const { data: st } = useApi<{ staff: StaffOut[] }>(can('hrms.manage') ? '/v1/hr/staff' : null);
  const { run, busy } = useSubmit();
  const toast = useToast();
  const [add, setAdd] = useState<{ title: string; staffId?: string; dueDate?: IsoDate } | null>(null);
  const toggle = async (t: TaskOut): Promise<void> => {
    haptic(t.status === 'open' ? 'success' : 'tick');
    try {
      await api.post(`/v1/hr/tasks/${t.id}/${t.status === 'open' ? 'done' : 'open'}`);
      invalidate('/v1/hr');
      if (t.status === 'open') toast({ message: 'Done!', icon: 'check-circle-outline', undo: () => void toggle({ ...t, status: 'done' }) });
    } catch (e) {
      toast({ message: e instanceof ApiFail ? e.message : 'Could not update.', tone: 'error' });
    }
  };
  const save = async () => {
    if (!add) return;
    const ok = await run(() => api.post('/v1/hr/tasks', add), 'Task added');
    if (ok) {
      invalidate('/v1/hr');
      setAdd(null);
    }
  };
  const today = todayIST();
  return (
    <Screen title="Tasks" footer={manager ? <BigButton icon="plus" label="New task" onPress={() => setAdd({ title: '', dueDate: today })} /> : undefined}>
      <Segmented options={[{ value: 'open', label: 'To do' }, { value: 'done', label: 'Done' }]} value={status} onChange={setStatus} />
      {!data ? <Pending error={error} onRetry={refresh} shape={['checks']} /> : data.tasks.length ? (
        data.tasks.map((t) => (
          <View key={t.id} className="flex-row items-center gap-2 rounded-card border border-border bg-surface px-4 py-2">
            <PressScale onPress={() => void toggle(t)} accessibilityRole="checkbox" accessibilityState={{ checked: t.status === 'done' }} accessibilityLabel={t.title} className="h-12 w-12 items-center justify-center">
              <Icon name={t.status === 'done' ? 'check-circle' : 'checkbox-blank-circle-outline'} size={30} color={t.status === 'done' ? color.success : color.inkSubtle} />
            </PressScale>
            <View className="flex-1">
              <AppText weight="medium" style={t.status === 'done' ? { textDecorationLine: 'line-through' } : undefined}>{t.title}</AppText>
              <AppText variant="caption" tone={t.dueDate && t.dueDate < today && t.status === 'open' ? 'danger' : 'muted'}>
                {[t.staffName, t.bookingTitle, t.dueDate ? `due ${dateLabel(t.dueDate)}` : null].filter(Boolean).join(' · ') || 'Anyone'}
              </AppText>
            </View>
          </View>
        ))
      ) : (
        <EmptyState icon="checkbox-marked-circle-outline" title={status === 'open' ? 'All clear' : 'Nothing finished yet'} />
      )}
      <Sheet visible={!!add} onClose={() => setAdd(null)} title="New task">
        {add ? (
          <>
            <TextField label="What needs doing" value={add.title} onChangeText={(v) => setAdd({ ...add, title: v })} autoFocus placeholder="Arrange 50 extra chairs" />
            {st?.staff.length ? <ChipPicker label="Who" options={st.staff.filter((s) => s.active).map((s) => ({ value: s.id, label: s.name }))} value={add.staffId} onChange={(v) => setAdd({ ...add, staffId: v === add.staffId ? undefined : v })} scroll /> : null}
            <DateField label="By" value={add.dueDate} onChange={(d) => setAdd({ ...add, dueDate: d })} />
            <BigButton icon="content-save-outline" label="Add task" onPress={save} loading={busy} disabled={add.title.trim().length < 2} disabledReason="Describe the task" />
          </>
        ) : null}
      </Sheet>
    </Screen>
  );
}
