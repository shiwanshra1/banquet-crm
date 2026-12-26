import { useState } from 'react';
import { FlatList, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { DIETS } from '@atithi/shared';
import { AppText, Badge, BigButton, ChipPicker, EmptyState, ErrorBanner, Icon, Pending, PressScale, Screen, Segmented, Sheet, SwitchRow, TextField, useToast } from '@/components';
import { color, useTheme } from '@/theme';
import { api } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { invalidate, useApi } from '@/lib/store';
import { useSubmit } from '@/lib/useSubmit';
import type { Guest } from '@/lib/types';

const DIET_LABEL: Record<string, string> = { veg: 'Veg', non_veg: 'Non-veg', jain: 'Jain', vegan: 'Vegan' };
const dietColor = (d: string) => ({ veg: color.success, non_veg: color.danger, jain: color.warning, vegan: color.successFill } as Record<string, string>)[d] ?? color.inkSubtle;

/**
 * Guest list + door check-in. Bulk add: paste one guest per line ("Name, 3, jain") — phones from WhatsApp groups work too.
 * At the door, one tap checks a party in (tap again to undo).
 */
export default function Guests() {
  useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const path = `/v1/bookings/${id}/guests`;
  const { data, error, refresh, refreshing } = useApi<{ guests: Guest[] }>(path);
  const { run, busy } = useSubmit();
  const toast = useToast();
  const [mode, setMode] = useState<'list' | 'door'>('list');
  const [q, setQ] = useState('');
  const [add, setAdd] = useState(false);
  const [bulk, setBulk] = useState('');
  const [name, setName] = useState('');
  const [party, setParty] = useState('1');
  const [diet, setDiet] = useState<(typeof DIETS)[number]>('veg');
  const [vip, setVip] = useState(false);
  const guests = (data?.guests ?? []).filter((g) => !q || g.name.toLowerCase().includes(q.toLowerCase()));
  const total = (data?.guests ?? []).reduce((s, g) => s + g.partySize, 0);
  const inside = (data?.guests ?? []).filter((g) => g.checkedInAt).reduce((s, g) => s + g.partySize, 0);

  const parseBulk = () =>
    bulk.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
      const parts = l.split(/[,;|]/).map((x) => x.trim());
      const nm = parts[0]!.replace(/\+?\d[\d\s-]{8,}/, '').trim() || 'Guest';
      const ph = l.match(/([6-9]\d{9})/)?.[1];
      const n = parts.slice(1).map(Number).find((x) => x > 0 && x < 50);
      const d = DIETS.find((x) => l.toLowerCase().includes(x.replace('_', '-')) || l.toLowerCase().includes(x));
      return { name: nm.slice(0, 120), phone: ph ?? '', partySize: n ?? 1, diet: d ?? 'veg' };
    });

  const save = async () => {
    const list = bulk.trim() ? parseBulk() : [{ name: name.trim(), partySize: Number(party) || 1, diet, vip }];
    const ok = await run(() => api.post(path, { guests: list }), `${list.length} guest${list.length > 1 ? 's' : ''} added`);
    if (ok) {
      setAdd(false);
      setBulk('');
      setName('');
      invalidate(path, `/v1/bookings/${id}`);
    }
  };
  const toggle = async (g: Guest) => {
    haptic(g.checkedInAt ? 'tick' : 'success');
    try {
      await api.patch(`${path}/${g.id}`, { checkedIn: !g.checkedInAt });
      invalidate(path, `/v1/bookings/${id}`);
      if (!g.checkedInAt) toast({ message: `${g.name} checked in (${g.partySize})`, icon: 'door-open' });
    } catch {
      toast({ message: 'Could not update. Check internet.', tone: 'error' });
    }
  };

  return (
    <Screen title="Guest list" subtitle={`${total} people · ${inside} inside`} scroll={false} footer={mode === 'list' ? <BigButton icon="account-plus-outline" label="Add guests" onPress={() => setAdd(true)} /> : undefined}>
      <FlatList
        data={guests}
        keyExtractor={(g) => g.id}
        onRefresh={refresh}
        refreshing={refreshing}
        contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 40 }}
        ListHeaderComponent={
          <View className="gap-2 pb-1">
            <ErrorBanner error={error} onRetry={refresh} />
            <Segmented options={[{ value: 'list', label: 'List', icon: 'format-list-bulleted' }, { value: 'door', label: 'Door check-in', icon: 'door-open' }]} value={mode} onChange={setMode} />
            <TextField label="Find a guest" icon="magnify" value={q} onChangeText={setQ} />
          </View>
        }
        ListEmptyComponent={!data ? <Pending error={error} onRetry={refresh} shape={['people']} /> : <EmptyState icon="account-group-outline" title="No guests yet" body="Paste a list — one guest per line." action="Add guests" onAction={() => setAdd(true)} />}
        renderItem={({ item: g }) => (
          <PressScale
            onPress={mode === 'door' ? () => void toggle(g) : undefined}
            disabled={mode !== 'door'}
            accessibilityRole={mode === 'door' ? 'checkbox' : undefined}
            accessibilityState={{ checked: !!g.checkedInAt }}
            className={`flex-row items-center gap-2 rounded-card border px-4 py-2 ${g.checkedInAt ? 'border-border bg-success-soft' : 'border-border bg-surface'}`}
            style={{ minHeight: 64 }}
          >
            <View className="h-3 w-3 rounded-chip" style={{ backgroundColor: dietColor(g.diet) }} />
            <View className="flex-1">
              <AppText weight="bold">{g.name}</AppText>
              <AppText variant="caption" tone="muted">
                {g.partySize} {g.partySize > 1 ? 'people' : 'person'} · {DIET_LABEL[g.diet]}
                {g.table ? ` · Table ${g.table}` : ''}
              </AppText>
            </View>
            {g.vip ? <Badge tone="sun" icon="star" label="VIP" /> : null}
            {mode === 'door' ? <Icon name={g.checkedInAt ? 'check-circle' : 'checkbox-blank-circle-outline'} size={30} color={g.checkedInAt ? color.success : color.inkSubtle} /> : null}
          </PressScale>
        )}
      />
      <Sheet visible={add} onClose={() => setAdd(false)} title="Add guests">
        <TextField label="Paste many (one per line)" value={bulk} onChangeText={setBulk} multiline placeholder={'Sharma family, 4\nAnita Jain, 2, jain\nRahul 9876543210'} hint={bulk.trim() ? `${parseBulk().length} guests found` : 'Or add one below'} />
        {!bulk.trim() ? (
          <>
            <TextField label="Name" value={name} onChangeText={setName} />
            <TextField label="People in party" value={party} onChangeText={setParty} keyboardType="number-pad" />
            <ChipPicker label="Food" options={DIETS.map((d) => ({ value: d, label: DIET_LABEL[d]! }))} value={diet} onChange={setDiet} />
            <SwitchRow title="VIP" value={vip} onChange={setVip} />
          </>
        ) : null}
        <BigButton icon="content-save-outline" label="Save" onPress={save} loading={busy} disabled={!bulk.trim() && name.trim().length < 1} disabledReason="Type a name or paste a list" />
      </Sheet>
    </Screen>
  );
}
