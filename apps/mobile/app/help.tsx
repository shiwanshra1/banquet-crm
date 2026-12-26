import { useState } from 'react';
import { View } from 'react-native';
import { HELP_KINDS } from '@atithi/shared';
import { AppText, Badge, BigButton, Card, ChipPicker, ErrorBanner, Pending, Screen, TextField } from '@/components';
import { useTheme } from '@/theme';
import { api } from '@/lib/api';
import { invalidate, useApi } from '@/lib/store';
import { HELP_LABEL, HELP_TONE, type AdminHelp } from '@/lib/admin';
import { ago } from '@/lib/labels3';
import { useSubmit } from '@/lib/useSubmit';

/** Write to the AtithiFlow team, and read their answers. A person writes back, not a robot. */
export default function Help() {
  useTheme();
  const { data, error, refresh, refreshing } = useApi<{ requests: AdminHelp[] }>('/v1/help');
  const { run, busy, fields } = useSubmit();
  const [kind, setKind] = useState<(typeof HELP_KINDS)[number]>('help');
  const [message, setMessage] = useState('');
  const send = async () => {
    if (await run(() => api.post('/v1/help', { kind, message }), 'Sent. The answer will show here.')) { setMessage(''); invalidate('/v1/help'); }
  };
  return (
    <Screen title="Help & complaints" subtitle="Write to the AtithiFlow team" onRefresh={refresh} refreshing={refreshing}>
      <Card>
        <View className="gap-2">
          <ChipPicker options={HELP_KINDS.map((k) => ({ value: k, label: HELP_LABEL[k] }))} value={kind} onChange={setKind} />
          <TextField label="What happened?" value={message} onChangeText={setMessage} multiline error={fields.message} testID="help-text" />
          <AppText variant="caption" tone="muted">Please do not write guest names or numbers here.</AppText>
          <BigButton icon="send" label="Send" onPress={send} loading={busy} disabled={message.trim().length < 5} disabledReason="Write a little more" testID="help-send" />
        </View>
      </Card>
      <ErrorBanner error={data ? error : null} onRetry={refresh} />
      {!data ? <Pending error={error} onRetry={refresh} shape={['cards']} /> : data.requests.map((r) => (
        <Card key={r.id}>
          <View className="flex-row items-center gap-2">
            <Badge tone={HELP_TONE[r.kind]} label={HELP_LABEL[r.kind]} />
            <AppText variant="caption" tone="muted" className="flex-1">{ago(r.createdAt)}</AppText>
            <Badge tone={r.status === 'done' ? 'green' : 'sun'} label={r.status === 'done' ? 'Answered' : 'Waiting'} />
          </View>
          <AppText className="mt-2">{r.message}</AppText>
          {r.reply ? <View className="mt-2 rounded-tile bg-primary-soft p-4"><AppText variant="tag" tone="muted">AtithiFlow team</AppText><AppText>{r.reply}</AppText></View> : null}
        </Card>
      ))}
    </Screen>
  );
}
