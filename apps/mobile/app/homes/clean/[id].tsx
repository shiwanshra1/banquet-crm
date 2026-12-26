import { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { AppText, BigButton, Card, ChipPicker, Icon, Pending, PressScale, Screen, SwitchRow, TextField } from '@/components';
import { color, useTheme } from '@/theme';
import { api } from '@/lib/api';
import { useApi } from '@/lib/store';
import { homesChanged, placeOf, type HomeDetail, type HomesToday } from '@/lib/homes';
import { useSubmit } from '@/lib/useSubmit';

/** Cleaning after a guest: tick the jobs, say how it was left, and the owner sees it at once. */
export default function Clean() {
  useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: all, error, refresh } = useApi<HomesToday>('/v1/homes');
  const home = all?.homes.find((h) => h.units.some((u) => u.roomId === id));
  const { data: d, error: err2, refresh: again } = useApi<HomeDetail>(home ? `/v1/homes/${home.id}` : null);
  const { run, busy, fields } = useSubmit();
  const [ticked, setTicked] = useState<string[]>([]);
  const [condition, setCondition] = useState<'good' | 'small_damage' | 'big_damage'>('good');
  const [damage, setDamage] = useState('');
  const [close, setClose] = useState(false);
  const [left, setLeft] = useState('');
  const [buy, setBuy] = useState('');
  const [note, setNote] = useState('');
  const unit = home?.units.find((u) => u.roomId === id);
  if (!d || !home || !unit) return <Screen title="Cleaning"><Pending error={error ?? err2} onRetry={() => { refresh(); again(); }} shape={['checks', 'chips', 'button']} /></Screen>;
  const jobs = d.home.checklist;
  const bad = condition !== 'good';
  const save = async () => {
    const ok = await run(() => api.post(`/v1/homes/units/${id}/done`, { skipped: jobs.filter((j) => !ticked.includes(j)), condition, damage: bad ? damage : '', closeHome: bad && close, leftBehind: left, toBuy: buy, note }), bad && close ? 'Closed for repair. The owner can see it.' : 'Clean and ready for the next guest');
    if (!ok) return;
    homesChanged();
    router.dismissTo('/');
  };
  return (
    <Screen title="Cleaning" subtitle={placeOf(home.name, unit.name, home.units.length === 1)}
      footer={<BigButton variant="success" icon="check" label={bad && close ? 'Save and close for repair' : 'Clean and ready'} onPress={save} loading={busy} disabled={bad && damage.trim().length < 3} disabledReason="Write what is damaged" testID="clean-done" />}>
      <Card tag={`${ticked.length} of ${jobs.length} done`}>
        {jobs.map((j) => {
          const on = ticked.includes(j);
          return (
            <PressScale key={j} tick onPress={() => setTicked(on ? ticked.filter((x) => x !== j) : [...ticked, j])} accessibilityRole="checkbox" accessibilityState={{ checked: on }} className="flex-row items-center gap-4 py-2" style={{ minHeight: 56 }}>
              <Icon name={on ? 'checkbox-marked-circle' : 'checkbox-blank-circle-outline'} size={28} color={on ? color.success : color.inkSubtle} />
              <AppText weight="medium" tone={on ? 'muted' : 'ink'} className="flex-1">{j}</AppText>
            </PressScale>
          );
        })}
      </Card>
      <ChipPicker label="How did the guest leave it?" options={[{ value: 'good', label: 'Good' }, { value: 'small_damage', label: 'Small damage' }, { value: 'big_damage', label: 'Big damage' }]} value={condition} onChange={setCondition} />
      {bad ? (
        <Card>
          <TextField label="What is damaged?" value={damage} onChangeText={setDamage} multiline error={fields.damage} />
          <SwitchRow title="Close it for guests" subtitle="Until the repair is marked as done" value={close} onChange={setClose} />
        </Card>
      ) : null}
      <View className="gap-2">
        <TextField label="Things to buy (optional)" value={buy} onChangeText={setBuy} placeholder="Soap, tissue, gas" />
        <TextField label="Did the guest forget something? (optional)" value={left} onChangeText={setLeft} />
        <TextField label="Note for the owner (optional)" value={note} onChangeText={setNote} multiline />
      </View>
    </Screen>
  );
}
