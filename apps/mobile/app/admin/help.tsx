import { useState } from 'react';
import { View } from 'react-native';
import { ROLE_LABEL } from '@atithi/shared';
import { AppText, Badge, BigButton, Card, EmptyState, ErrorBanner, Pending, Screen, Segmented, Sheet, TextField } from '@/components';
import { useTheme } from '@/theme';
import { api } from '@/lib/api';
import { HELP_LABEL, HELP_TONE, type AdminHelp } from '@/lib/admin';
import { ago } from '@/lib/labels3';
import { invalidate, useApi } from '@/lib/store';
import { useSubmit } from '@/lib/useSubmit';

/** Messages from owners and staff: complaints first. The answer shows in their app. */
export default function AdminHelpPage() {
  useTheme();
  const [status, setStatus] = useState<'open' | 'done'>('open');
  const { data, error, refresh, refreshing } = useApi<{ requests: AdminHelp[] }>(`/v1/admin/help?status=${status}`);
  const [open, setOpen] = useState<AdminHelp | null>(null);
  const [reply, setReply] = useState('');
  const { run, busy } = useSubmit();
  const send = async () => {
    if (open && (await run(() => api.post(`/v1/admin/help/${open.id}`, { reply }), 'Answer sent'))) { invalidate('/v1/admin'); setOpen(null); }
  };
  return (
    <Screen title="Help & complaints" subtitle="From owners and their teams" onRefresh={refresh} refreshing={refreshing}>
      <Segmented options={[{ value: 'open', label: 'Waiting' }, { value: 'done', label: 'Answered' }]} value={status} onChange={setStatus} />
      <ErrorBanner error={data ? error : null} onRetry={refresh} />
      {!data ? <Pending error={error} onRetry={refresh} shape={['cards']} /> : !data.requests.length ? <EmptyState icon="check-circle-outline" title={status === 'open' ? 'Nobody is waiting' : 'Nothing here yet'} /> : data.requests.map((r) => (
        <Card key={r.id}>
          <View className="flex-row items-center gap-2">
            <Badge tone={HELP_TONE[r.kind]} label={HELP_LABEL[r.kind]} />
            <AppText variant="caption" tone="muted">{ago(r.createdAt)}</AppText>
          </View>
          <AppText className="mt-2">{r.message}</AppText>
          <AppText variant="caption" tone="muted" className="mt-1">{`${r.name ?? r.email ?? 'Someone'}${r.role ? ` · ${ROLE_LABEL[r.role]}` : ''} · ${r.property}`}</AppText>
          {r.reply ? <View className="mt-2 rounded-tile bg-primary-soft p-4"><AppText>{r.reply}</AppText></View> : null}
          <View className="mt-2"><BigButton compact variant="soft" icon="reply" label={r.reply ? 'Change the answer' : 'Answer'} onPress={() => { setReply(r.reply); setOpen(r); }} testID={`answer-${r.id}`} /></View>
        </Card>
      ))}
      <Sheet visible={!!open} onClose={() => setOpen(null)} title="Your answer">
        {open ? (
          <>
            <AppText tone="muted">{open.message}</AppText>
            <TextField label="Answer" value={reply} onChangeText={setReply} multiline testID="answer-text" />
            <BigButton icon="send" label="Send" onPress={send} loading={busy} disabled={reply.trim().length < 2} disabledReason="Write an answer" testID="answer-send" />
          </>
        ) : null}
      </Sheet>
    </Screen>
  );
}
