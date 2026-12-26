import { useState } from 'react';
import { View } from 'react-native';
import { AppText, Badge, BigButton, Card, ChipPicker, Divider, EmptyState, Icon, ListRow, Pending, PressScale, Screen, Segmented, Sheet, TextField } from '@/components';
import { color, useTheme } from '@/theme';
import { api, ApiFail } from '@/lib/api';
import { useSession } from '@/lib/session';
import { invalidate, useApi } from '@/lib/store';
import { formatINR, qty } from '@/lib/format';
import { useSubmit } from '@/lib/useSubmit';
import { useToast } from '@/components/Toast';
import { ago, OUTLET_ICON } from '@/lib/labels3';
import type { Place } from '@/lib/types3';
import type { IconName } from '@/components';

interface Locations { locations: Place[]; sharing: { id: string; name: string; uses: string }[] }
interface AtPlace { place: { name: string }; items: { id: string; name: string; unit: string; category: string; onHand: number; valuePaise: number; low: boolean }[] }
interface Transfer { id: string; at: string; note: string; to: string; byName: string; lines: { item: string; unit: string; qty: number }[] }

/** Stock per place (main store + each outlet with its own store), send stock between them, use or waste at an outlet. */
export default function Places() {
  useTheme();
  const { can } = useSession();
  const { data, error, refresh, refreshing } = useApi<Locations>('/v1/stock/locations');
  const [loc, setLoc] = useState('main');
  const { data: at, error: atError, refresh: atRefresh } = useApi<AtPlace>(`/v1/stock/at/${loc}`);
  const { data: tr } = useApi<{ transfers: Transfer[] }>('/v1/stock/transfers');
  const [tab, setTab] = useState<'stock' | 'moves'>('stock');
  const [send, setSend] = useState<{ to?: string; qty: Record<string, string>; note: string } | null>(null);
  const [use, setUse] = useState<{ type: 'issue' | 'wastage'; qty: Record<string, string>; reason: string } | null>(null);
  const { run, busy } = useSubmit();
  const toast = useToast();
  const [short, setShort] = useState<string>();
  const after = () => invalidate('/v1/stock', '/v1/inventory', '/v1/command');

  const lines = (q: Record<string, string>) => Object.entries(q).map(([itemId, v]) => ({ itemId, qty: Number(v) })).filter((l) => l.qty > 0);
  const submit = async (fn: () => Promise<unknown>, ok: string, close: () => void) => {
    setShort(undefined);
    try {
      await fn();
      after();
      close();
      toast({ message: ok });
    } catch (e) {
      if (e instanceof ApiFail && e.code === 'not_enough_stock') {
        const item = at?.items.find((i) => i.id === e.details?.itemId);
        setShort(`Only ${qty(Number(e.details?.onHand ?? 0), item?.unit ?? '')} of ${item?.name ?? 'an item'} here.`);
      } else await run(() => Promise.reject(e));
    }
  };
  if (!data) return <Screen title="Stock by place"><Pending error={error} onRetry={refresh} shape={['places', 'segments', 'rows']} /></Screen>;
  const places = data.locations;
  const here = places.find((p) => p.id === loc);
  const items = (at?.items ?? []).filter((i) => i.onHand > 0 || loc === 'main');
  const nameOf = (id: string) => places.find((p) => p.id === id)?.name ?? (id === 'main' ? 'Main store' : 'Outlet');
  return (
    <Screen title="Stock by place" subtitle="Main store and outlet stores" onRefresh={refresh} refreshing={refreshing}
      footer={can('inventory.manage') && places.length > 1 ? (
        <View className="flex-row gap-2">
          <View className="flex-1"><BigButton icon="truck-fast-outline" label="Send stock" onPress={() => setSend({ to: loc === 'main' ? places[1]?.id : 'main', qty: {}, note: '' })} /></View>
          {loc !== 'main' ? <View className="flex-1"><BigButton variant="secondary" icon="silverware-fork-knife" label="Use / waste" onPress={() => setUse({ type: 'issue', qty: {}, reason: '' })} /></View> : null}
        </View>
      ) : undefined}
    >
      <View className="flex-row flex-wrap gap-2">
        {places.map((p) => (
          <PressScale key={p.id} onPress={() => setLoc(p.id)} accessibilityRole="button" accessibilityState={{ selected: loc === p.id }} className={`gap-1 rounded-card border p-4 ${loc === p.id ? 'border-primary bg-primary-soft' : 'border-border bg-surface'}`} style={{ width: '47%' }}>
            <View className="flex-row items-center gap-2">
              <Icon name={(OUTLET_ICON[p.type] ?? 'store-outline') as IconName} size={20} color={color.primary} />
              <AppText weight="bold" numberOfLines={1} className="flex-1">{p.name}</AppText>
            </View>
            <AppText variant="caption" tone="muted">{p.items} {p.items === 1 ? 'item' : 'items'} · {formatINR(p.valuePaise)}</AppText>
            {p.wastage30Paise ? <AppText variant="tag" tone="danger">Wasted {formatINR(p.wastage30Paise)} in 30 days</AppText> : null}
          </PressScale>
        ))}
      </View>
      {data.sharing.length ? <AppText variant="caption" tone="muted">{data.sharing.map((s) => `${s.name} uses ${nameOf(s.uses)}`).join(' · ')}</AppText> : null}
      {places.length === 1 ? <Card quiet><AppText variant="caption">Add outlets with their own kitchen/store in Set up property to keep separate stock.</AppText></Card> : null}
      <Segmented options={[{ value: 'stock', label: `At ${here?.name ?? 'store'}` }, { value: 'moves', label: 'Transfers' }]} value={tab} onChange={setTab} />
      {tab === 'stock' ? (
        !at ? <Pending error={atError} onRetry={atRefresh} shape={['rows']} /> : !items.length ? <EmptyState icon="package-variant" title="Nothing here yet" body={loc === 'main' ? 'Add items in Stock.' : 'Send stock from the main store.'} /> : (
          <Card>
            {items.map((i, k) => (
              <View key={i.id}>
                {k ? <Divider /> : null}
                <ListRow title={i.name} subtitle={`${i.category} · ${formatINR(i.valuePaise)}`} right={<Badge tone={i.low ? 'danger' : i.onHand > 0 ? 'green' : 'grey'} label={qty(i.onHand, i.unit)} />} />
              </View>
            ))}
          </Card>
        )
      ) : !tr?.transfers.length ? <EmptyState icon="truck-outline" title="No transfers yet" /> : (
        <Card>
          {tr.transfers.map((t) => <ListRow key={t.id} icon="truck-fast-outline" title={`To ${nameOf(t.to)}`} subtitle={`${t.lines.map((l) => `${l.item} ${qty(l.qty, l.unit)}`).join(', ')} · ${t.byName} · ${ago(t.at)}`} />)}
        </Card>
      )}

      <Sheet visible={!!send} onClose={() => setSend(null)} title={`Send from ${here?.name ?? ''}`}>
        {send ? (
          <>
            <ChipPicker label="To" options={places.filter((p) => p.id !== loc).map((p) => ({ value: p.id, label: p.name }))} value={send.to} onChange={(v) => setSend({ ...send, to: v })} scroll />
            {(at?.items ?? []).filter((i) => i.onHand > 0).map((i) => (
              <View key={i.id} className="flex-row items-center gap-2">
                <View className="flex-1"><AppText weight="medium">{i.name}</AppText><AppText variant="caption" tone="muted">have {qty(i.onHand, i.unit)}</AppText></View>
                <View style={{ width: 110 }}><TextField label={i.unit} value={send.qty[i.id] ?? ''} onChangeText={(v) => setSend({ ...send, qty: { ...send.qty, [i.id]: v } })} keyboardType="decimal-pad" /></View>
              </View>
            ))}
            <TextField label="Note" value={send.note} onChangeText={(v) => setSend({ ...send, note: v })} />
            {short ? <AppText tone="danger">{short}</AppText> : null}
            <BigButton icon="truck-fast-outline" label="Send" loading={busy} disabled={!send.to || !lines(send.qty).length} disabledReason="Pick where and how much"
              onPress={() => void submit(() => api.post('/v1/stock/transfers', { from: loc === 'main' ? null : loc, to: send.to === 'main' ? null : send.to, lines: lines(send.qty), note: send.note }), 'Stock sent', () => setSend(null))} />
          </>
        ) : null}
      </Sheet>
      <Sheet visible={!!use} onClose={() => setUse(null)} title={`Use or waste at ${here?.name ?? ''}`}>
        {use ? (
          <>
            <Segmented options={[{ value: 'issue', label: 'Used in kitchen' }, { value: 'wastage', label: 'Wasted' }]} value={use.type} onChange={(v) => setUse({ ...use, type: v })} />
            {items.map((i) => (
              <View key={i.id} className="flex-row items-center gap-2">
                <View className="flex-1"><AppText weight="medium">{i.name}</AppText><AppText variant="caption" tone="muted">have {qty(i.onHand, i.unit)}</AppText></View>
                <View style={{ width: 110 }}><TextField label={i.unit} value={use.qty[i.id] ?? ''} onChangeText={(v) => setUse({ ...use, qty: { ...use.qty, [i.id]: v } })} keyboardType="decimal-pad" /></View>
              </View>
            ))}
            {use.type === 'wastage' ? <TextField label="Why" value={use.reason} onChangeText={(v) => setUse({ ...use, reason: v })} placeholder="Spoilt, broken, expired…" /> : null}
            {short ? <AppText tone="danger">{short}</AppText> : null}
            <BigButton icon="content-save-outline" label="Save" loading={busy} disabled={!lines(use.qty).length} disabledReason="Enter a quantity"
              onPress={() => void submit(() => api.post(`/v1/stock/at/${loc}/use`, { type: use.type, lines: lines(use.qty), reason: use.reason || undefined }), 'Saved', () => setUse(null))} />
          </>
        ) : null}
      </Sheet>
    </Screen>
  );
}
