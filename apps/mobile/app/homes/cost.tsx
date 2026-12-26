import { useState } from 'react';
import { router } from 'expo-router';
import { HOME_COSTS, todayIST, type IsoDate } from '@atithi/shared';
import { BigButton, ChipPicker, DateField, Pending, Screen, TextField } from '@/components';
import { useTheme } from '@/theme';
import { api } from '@/lib/api';
import { useApi } from '@/lib/store';
import { rupeesToPaise } from '@/lib/format';
import { COST_LABEL, homesChanged, type HomesToday } from '@/lib/homes';
import { useSubmit } from '@/lib/useSubmit';

/** Money spent on a home. Caretakers write what they paid; the owner sees it against the earnings. */
export default function Cost() {
  useTheme();
  const { data, error, refresh } = useApi<HomesToday>('/v1/homes');
  const { run, busy, fields } = useSubmit();
  const [home, setHome] = useState<string>();
  const [kind, setKind] = useState<(typeof HOME_COSTS)[number]>('supplies');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [on, setOn] = useState<IsoDate>(todayIST());
  if (!data) return <Screen title="Money spent"><Pending error={error} onRetry={refresh} shape={['chips', 'chips', 'form']} /></Screen>;
  const homeId = home ?? (data.homes.length === 1 ? data.homes[0]!.id : undefined);
  const save = async () => {
    if (await run(() => api.post('/v1/homes/costs', { homeId, kind, amountPaise: rupeesToPaise(amount), note, spentOn: on }), 'Saved')) { homesChanged(); router.back(); }
  };
  return (
    <Screen title="Money spent" footer={<BigButton icon="content-save-outline" label="Save" onPress={save} loading={busy} disabled={!homeId || !rupeesToPaise(amount)} disabledReason="Choose a home and enter the amount" testID="cost-save" />}>
      <ChipPicker label="Which home?" icon="home-outline" options={data.homes.map((h) => ({ value: h.id, label: h.name }))} value={homeId} onChange={setHome} />
      <ChipPicker label="On what?" options={HOME_COSTS.map((k) => ({ value: k, label: COST_LABEL[k] }))} value={kind} onChange={setKind} />
      <TextField label="Amount" prefix="₹" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" error={fields.amountPaise} testID="cost-amount" />
      <TextField label="Note (optional)" value={note} onChangeText={setNote} />
      <DateField label="Date" value={on} onChange={setOn} allowPast error={fields.spentOn} />
    </Screen>
  );
}
