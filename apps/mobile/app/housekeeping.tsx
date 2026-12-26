import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { HK_STATUSES } from '@atithi/shared';
import { AppText, Badge, BigButton, Card, EmptyState, ErrorBanner, Legend, Pending, PressScale, Screen, Segmented, Sheet, TextField } from '@/components';
import { color, useTheme } from '@/theme';
import { api } from '@/lib/api';
import { invalidate, useApi } from '@/lib/store';
import { useSubmit } from '@/lib/useSubmit';
import { ago, hkColor, HK_LABEL, STATE_LABEL } from '@/lib/labels3';
import type { HkRoom } from '@/lib/types3';

interface HkData { date: string; rooms: HkRoom[]; counts: Record<'clean' | 'dirty' | 'cleaning' | 'inspected' | 'outOfOrder', number>; team: { name: string; assignment: string }[] }
const NEXT: Record<string, string> = { dirty: 'cleaning', cleaning: 'clean', clean: 'inspected', inspected: 'inspected', out_of_order: 'dirty' };

/** Room cleaning board: tap a room to move it dirty → cleaning → clean → inspected. Departures first. */
export default function Housekeeping() {
  useTheme();
  const { data, error, refresh, refreshing } = useApi<HkData>('/v1/hotel/housekeeping');
  const [filter, setFilter] = useState<'todo' | 'all'>('todo');
  const [open, setOpen] = useState<HkRoom | null>(null);
  const [note, setNote] = useState('');
  const { run, busy } = useSubmit();
  const set = async (r: HkRoom, status: string, n = '') => {
    if (await run(() => api.patch(`/v1/hotel/rooms/${r.id}/hk`, { status, note: n }))) {
      invalidate('/v1/hotel/housekeeping', '/v1/command', '/v1/rooms');
      setOpen(null);
    }
  };
  if (!data) return <Screen title="Housekeeping"><Pending error={error} onRetry={refresh} shape={['counts', 'segments', 'tables']} /></Screen>;
  const order: Record<string, number> = { overdue: 0, departing: 0, arriving: 1, occupied: 2, vacant: 3 };
  const rooms = data.rooms
    .filter((r) => filter === 'all' || r.hkStatus === 'dirty' || r.hkStatus === 'cleaning' || (r.hkStatus === 'clean' && r.occupancy === 'arriving'))
    .sort((a, b) => (order[a.occupancy] ?? 3) - (order[b.occupancy] ?? 3) || a.number.localeCompare(b.number, 'en', { numeric: true }));
  return (
    <Screen title="Housekeeping" subtitle={`${data.counts.dirty} dirty · ${data.counts.cleaning} cleaning · ${data.counts.clean + data.counts.inspected} ready`} onRefresh={refresh} refreshing={refreshing}>
      <ErrorBanner error={error} onRetry={refresh} />
      <View className="flex-row gap-2">
        {(['dirty', 'cleaning', 'clean', 'inspected', 'out_of_order'] as const).map((k) => (
          <View key={k} className="flex-1 items-center rounded-tile py-2" style={{ backgroundColor: hkColor(k).bg }}>
            <AppText variant="title" weight="bold" style={{ color: hkColor(k).fg }}>{data.counts[k === 'out_of_order' ? 'outOfOrder' : k]}</AppText>
            <AppText variant="tag" style={{ color: hkColor(k).fg }} numberOfLines={1}>{HK_LABEL[k]}</AppText>
          </View>
        ))}
      </View>
      <Segmented options={[{ value: 'todo', label: 'To do' }, { value: 'all', label: 'All rooms' }]} value={filter} onChange={setFilter} />
      {!rooms.length ? <EmptyState icon="broom" title="All rooms are ready" body="Nothing to clean right now." /> : (
        <View className="flex-row flex-wrap gap-2">
          {rooms.map((r) => {
            const c = hkColor(r.hkStatus);
            return (
              <PressScale key={r.id} onPress={() => { setOpen(r); setNote(r.hkNote); }} accessibilityRole="button" accessibilityLabel={`Room ${r.number}, ${HK_LABEL[r.hkStatus]}, ${STATE_LABEL[r.occupancy]}`} style={{ width: '30.5%', backgroundColor: c.bg, borderRadius: 16, padding: 10, minHeight: 92 }}>
                <AppText variant="title" weight="bold" style={{ color: c.fg }}>{r.number}</AppText>
                <AppText variant="tag" weight="bold" style={{ color: c.fg }}>{HK_LABEL[r.hkStatus]}</AppText>
                <AppText variant="tag" tone="muted" numberOfLines={1}>{STATE_LABEL[r.occupancy]}{r.guests ? ` · ${r.guests}p` : ''}</AppText>
                {r.occupancy === 'departing' || r.occupancy === 'arriving' ? <View className="absolute right-2 top-2 h-2.5 w-2.5 rounded-chip" style={{ backgroundColor: r.occupancy === 'arriving' ? color.action : color.warningFill }} /> : null}
              </PressScale>
            );
          })}
        </View>
      )}
      <Legend items={[{ label: 'Guest arriving today', color: color.action }, { label: 'Guest leaving today', color: color.warningFill }]} />
      {data.team.length ? (
        <Card tag="Team today">
          {data.team.map((t) => <AppText key={t.name} variant="caption">{t.name}{t.assignment ? ` — ${t.assignment}` : ''}</AppText>)}
        </Card>
      ) : null}

      <Sheet visible={!!open} onClose={() => setOpen(null)} title={open ? `Room ${open.number} · ${open.type}` : ''}>
        {open ? (
          <>
            <View className="flex-row flex-wrap gap-2">
              <Badge tone={open.hkStatus === 'dirty' ? 'peach' : open.hkStatus === 'out_of_order' ? 'danger' : 'green'} label={HK_LABEL[open.hkStatus] ?? open.hkStatus} />
              <Badge tone="blue" label={STATE_LABEL[open.occupancy] ?? open.occupancy} />
              {open.updatedAt ? <Badge tone="grey" label={`${open.updatedBy ?? ''} ${ago(open.updatedAt)}`} /> : null}
            </View>
            {open.hkStatus !== 'inspected' && open.hkStatus !== 'out_of_order' ? (
              <BigButton variant="success" icon="arrow-right-bold" label={`Mark ${HK_LABEL[NEXT[open.hkStatus]!]}`} onPress={() => void set(open, NEXT[open.hkStatus]!, note)} loading={busy} />
            ) : null}
            <View className="flex-row flex-wrap gap-2">
              {HK_STATUSES.filter((s) => s !== open.hkStatus && s !== 'out_of_order').map((s) => <BigButton key={s} compact variant="soft" label={HK_LABEL[s]!} onPress={() => void set(open, s, note)} />)}
            </View>
            <TextField label="Note (e.g. AC remote missing)" value={note} onChangeText={setNote} />
            <BigButton variant="secondary" icon="wrench-outline" label="Report a repair" onPress={() => { setOpen(null); router.push(`/tickets?roomId=${open.id}` as never); }} />
          </>
        ) : null}
      </Sheet>
    </Screen>
  );
}
