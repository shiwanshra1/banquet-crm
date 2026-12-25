import { useState } from 'react';
import { Share, View } from 'react-native';
import { AppText, BigButton, Card, Divider, HoldToConfirm, Icon, KeyValue, ListRow, Pending, Screen, Sheet, SwitchRow, TextField } from '@/components';
import { color, useTheme } from '@/theme';
import { api } from '@/lib/api';
import { invalidate, useApi } from '@/lib/store';
import { useSubmit } from '@/lib/useSubmit';
import { ago } from '@/lib/labels3';

interface Ai { enabled: boolean; sharePersonal: boolean; keys: { id: string; name: string; prefix: string; createdAt: string; lastUsedAt: string | null }[]; log: { at: string; summary: string }[]; mcpUrl: string }

/** Owner only: let Claude or ChatGPT read the business (read-only), with guest details hidden by default. */
export default function AiConnector() {
  useTheme();
  const { data, error, refresh } = useApi<Ai>('/v1/ai');
  const { run, busy } = useSubmit();
  const [newKey, setNewKey] = useState<string | null>(null);
  const [name, setName] = useState('Claude');
  const [ask, setAsk] = useState(false);
  const patch = async (b: Record<string, boolean>, ok: string) => {
    if (await run(() => api.patch('/v1/ai', b), ok)) invalidate('/v1/ai');
  };
  const create = async () => {
    const r = await run(() => api.post<{ key: string }>('/v1/ai/keys', { name }));
    if (r) {
      setNewKey(r.key);
      setAsk(false);
      invalidate('/v1/ai');
    }
  };
  const revoke = async (id: string) => {
    if (await run(() => api.del(`/v1/ai/keys/${id}`), 'Key switched off')) invalidate('/v1/ai');
  };
  if (!data) return <Screen title="Claude / ChatGPT"><Pending error={error} onRetry={refresh} shape={['text', 'actions', 'list']} /></Screen>;
  return (
    <Screen title="Claude / ChatGPT" subtitle="Ask about your business in your AI app">
      <Card quiet>
        <View className="flex-row gap-2">
          <Icon name="robot-happy-outline" size={28} color={color.success} />
          <AppText variant="caption" className="flex-1">Connect AtithiFlow to Claude or ChatGPT and ask things like “How did the cafe do this week?” or “Which dates are we losing rooms?”. It can only read — it cannot change, book or delete anything.</AppText>
        </View>
      </Card>
      <Card>
        <SwitchRow title="Allow AI access" subtitle={data.enabled ? 'On — connected apps can read your reports' : 'Off — nothing can connect'} value={data.enabled} onChange={(v) => void patch({ enabled: v }, v ? 'AI access on' : 'AI access off — all connections stopped')} />
        <Divider />
        <SwitchRow title="Show guest names and phone numbers" subtitle={data.sharePersonal ? 'Shown to the AI' : 'Hidden (recommended) — the AI sees “Guest ••12”'} value={data.sharePersonal} onChange={(v) => void patch({ sharePersonal: v }, v ? 'Guest details will be shown' : 'Guest details hidden')} disabled={!data.enabled} />
      </Card>
      {data.enabled ? (
        <>
          <Card tag="How to connect" title="Add a custom connector">
            <AppText variant="caption" tone="muted">In Claude: Settings → Connectors → Add custom connector. In ChatGPT: Settings → Connectors (developer mode). Paste this address:</AppText>
            <AppText weight="bold" selectable className="mt-2 rounded-tile bg-primary-soft p-4">{data.mcpUrl}</AppText>
            <AppText variant="caption" tone="muted" className="mt-2">When it asks you to sign in, paste a key from below.</AppText>
            <View className="mt-2"><BigButton compact variant="soft" icon="share-variant" label="Share the address" onPress={() => void Share.share({ message: data.mcpUrl })} /></View>
          </Card>
          <Card tag="Keys" right={<BigButton compact variant="soft" icon="plus" label="New key" onPress={() => setAsk(true)} />}>
            {data.keys.length ? data.keys.map((k) => (
              <View key={k.id} className="gap-1 py-2">
                <ListRow icon="key-outline" title={`${k.name} · ${k.prefix}…`} subtitle={k.lastUsedAt ? `Last used ${ago(k.lastUsedAt)}` : `Made ${ago(k.createdAt)} · not used yet`} />
                <HoldToConfirm label="Hold to switch off this key" holdLabel="Keep holding…" icon="key-remove" onConfirm={() => void revoke(k.id)} />
              </View>
            )) : <AppText tone="muted">No keys yet.</AppText>}
          </Card>
          <Card tag="What the AI asked (last 30)">
            {data.log.length ? data.log.map((l, i) => <KeyValue key={i} k={l.summary} v={ago(l.at)} />) : <AppText tone="muted">Nothing yet. Every question is listed here.</AppText>}
          </Card>
        </>
      ) : null}

      <Sheet visible={ask} onClose={() => setAsk(false)} title="New key">
        <TextField label="Name it" value={name} onChangeText={setName} placeholder="Claude on my phone" />
        <BigButton icon="key-plus" label="Make key" onPress={create} loading={busy} />
      </Sheet>
      <Sheet visible={!!newKey} onClose={() => setNewKey(null)} title="Your new key">
        <AppText tone="danger" weight="medium">Copy it now — it will not be shown again.</AppText>
        <AppText selectable weight="bold" className="rounded-tile bg-primary-soft p-4" style={{ fontFamily: 'monospace' }}>{newKey}</AppText>
        <AppText variant="caption" tone="muted">Long-press to copy, or share it to yourself. Treat it like a password.</AppText>
        <BigButton variant="soft" icon="share-variant" label="Share to myself" onPress={() => newKey && void Share.share({ message: newKey })} />
        <BigButton icon="check" label="Done" onPress={() => setNewKey(null)} />
      </Sheet>
    </Screen>
  );
}
