import { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { AppText, Badge, BigButton, Card, ChipPicker, EmptyState, HeaderIcon, KeyValue, ListRow, Pending, Screen, Sheet, SwitchRow, TextField } from '@/components';
import { color, useTheme } from '@/theme';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/store';
import { formatINR } from '@/lib/format';
import { ago } from '@/lib/labels3';
import { CONDITION, homesChanged, placeOf, STATE, stayDates, type HomeDetail } from '@/lib/homes';
import { useSubmit } from '@/lib/useSubmit';

/** One home: what each part of it is doing, who comes next, how it was left, repairs, and who looks after it. */
export default function HomePage() {
  useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { can } = useSession();
  const boss = can('org.manage');
  const { data: d, error, refresh, refreshing } = useApi<HomeDetail>(`/v1/homes/${id}`);
  const { data: team } = useApi<{ people: { uid: string; name: string; role: string }[] }>(boss ? '/v1/homes/people' : null);
  const { run, busy, fields } = useSubmit();
  const [pick, setPick] = useState<string[] | null>(null);
  const [fix, setFix] = useState<{ roomId: string; title: string; urgent: boolean; close: boolean } | null>(null);
  if (!d) return <Screen title="Home"><Pending error={error} onRetry={refresh} shape={['cards', 'list']} /></Screen>;
  const h = d.home;
  const one = d.units.length === 1;
  const nameOf = (roomId: string) => { const u = d.units.find((x) => x.roomId === roomId); return u && !one ? u.name : ''; };
  const save = async (fn: () => Promise<unknown>, ok: string, close: () => void) => {
    if (await run(fn, ok)) { homesChanged(); close(); }
  };
  return (
    <Screen title={h.name} subtitle={h.address || undefined} onRefresh={refresh} refreshing={refreshing} actions={boss ? <HeaderIcon icon="pencil-outline" label="Change this home" onPress={() => router.push(`/homes/edit?id=${id}`)} testID="edit-home" /> : null}>
      {d.units.map((u) => {
        const s = STATE[u.state];
        const cal = u.calendars ?? [];
        return (
          <Card key={u.roomId}>
            <View className="flex-row items-start gap-2">
              <View className="flex-1">
                <AppText variant="bodyLg" weight="bold">{placeOf(h.name, u.name, one)}</AppText>
                <AppText variant="caption" tone="muted">{`Sleeps ${u.sleeps}${u.ratePaise ? ` · ${formatINR(u.ratePaise)} a night` : ''}`}</AppText>
              </View>
              <Badge tone={s.tone} icon={s.icon} label={s.label} />
            </View>
            <View className="mt-2 flex-row gap-2">
              {boss ? <View className="flex-1"><BigButton compact variant="soft" icon="calendar-plus" label="Book" onPress={() => router.push(`/homes/book?roomId=${u.roomId}`)} /></View> : null}
              {u.state === 'repair' ? null : <View className="flex-1"><BigButton compact variant="soft" icon="broom" label="Clean" onPress={() => router.push(`/homes/clean/${u.roomId}?homeId=${id}`)} testID={`clean-${u.roomId}`} /></View>}
              <View className="flex-1"><BigButton compact variant="soft" icon="wrench-outline" label="Repair" onPress={() => setFix({ roomId: u.roomId, title: '', urgent: false, close: false })} testID={`repair-${u.roomId}`} /></View>
            </View>
            {boss ? <View className="mt-2"><ListRow icon="calendar-sync" title="Airbnb and Booking.com calendar" subtitle={cal.find((k) => k.problem)?.problem ?? (cal.length ? `${cal.length === 1 ? '1 calendar' : `${cal.length} calendars`} joined` : 'Not joined yet')} onPress={() => router.push(`/homes/calendar/${u.roomId}?homeId=${id}`)} testID={`cal-${u.roomId}`} /></View> : null}
          </Card>
        );
      })}

      {d.repairs.length ? (
        <Card tag="Repairs">
          {d.repairs.map((r) => (
            <ListRow key={r.id} icon="wrench-outline" iconBg={r.urgent || r.closed ? color.dangerSoft : undefined} iconColor={r.urgent || r.closed ? color.danger : undefined} title={r.title} subtitle={[nameOf(r.roomId), ago(r.at), r.closed ? 'Closed for guests' : ''].filter(Boolean).join(' · ')}
              right={<BigButton compact variant="soft" icon="check" label="Done" loading={busy} onPress={() => void save(() => api.post(`/v1/homes/repairs/${r.id}/done`), 'Repair marked as done', () => undefined)} testID={`fixed-${r.id}`} />} />
          ))}
        </Card>
      ) : null}

      <Card tag="Guests coming">
        {d.stays.length ? d.stays.map((s) => (
          <ListRow key={s.id} icon={s.status === 'in' ? 'account-check-outline' : 'calendar-account-outline'} iconBg={s.status === 'in' ? color.successSoft : undefined} iconColor={s.status === 'in' ? color.success : undefined} title={s.guestName} subtitle={[nameOf(s.roomId), stayDates(s)].filter(Boolean).join(' · ')}
            right={s.needsDetails ? <Badge tone="sun" label="Add details" /> : s.status === 'in' ? <Badge tone="green" label="Here now" /> : undefined} onPress={() => router.push(`/homes/stay/${s.id}`)} />
        )) : <EmptyState icon="calendar-blank-outline" title="No bookings yet" />}
      </Card>

      <Card tag="Caretakers" right={boss ? <BigButton compact variant="soft" icon="account-plus-outline" label="Choose" onPress={() => setPick(d.caretakers.map((k) => k.uid))} testID="choose-caretakers" /> : undefined}>
        {d.caretakers.length ? d.caretakers.map((k) => <ListRow key={k.uid} icon="account-outline" title={k.name} />) : <AppText tone="muted">Nobody yet. A caretaker sees only the homes you give them.</AppText>}
      </Card>

      <Card tag="For the guest">
        <KeyValue k="Check in" v={h.checkInTime} />
        <KeyValue k="Check out" v={h.checkOutTime} />
        {h.wifiName ? <KeyValue k="Wi-Fi" v={h.wifiName} /> : null}
        {h.wifiPass ? <KeyValue k="Wi-Fi password" v={h.wifiPass} /> : null}
        {h.entryNote ? <AppText variant="caption" tone="muted" className="mt-1">{h.entryNote}</AppText> : null}
        {h.rules ? <AppText variant="caption" tone="muted" className="mt-1">{h.rules}</AppText> : null}
      </Card>

      <Card tag="How it was left">
        {d.cleanings.length ? d.cleanings.map((k) => (
          <View key={k.id} className="gap-1 border-b border-border py-2">
            <View className="flex-row items-center gap-2">
              <AppText weight="medium" className="flex-1">{[nameOf(k.roomId), k.after ? `After: ${k.after}` : 'Cleaned'].filter(Boolean).join(' · ')}</AppText>
              <Badge tone={CONDITION[k.condition]!.tone} label={CONDITION[k.condition]!.label} />
            </View>
            <AppText variant="caption" tone="muted">{[k.by, ago(k.doneAt), k.startedAt ? `${Math.max(1, Math.round((Date.parse(k.doneAt) - Date.parse(k.startedAt)) / 60_000))} min` : ''].filter(Boolean).join(' · ')}</AppText>
            {k.damage ? <AppText variant="caption" tone="danger">{k.damage}</AppText> : null}
            {k.skipped.length ? <AppText variant="caption" tone="danger">{`Not done: ${k.skipped.join(', ')}`}</AppText> : null}
            {k.leftBehind ? <AppText variant="caption">{`Guest forgot: ${k.leftBehind}`}</AppText> : null}
            {k.note ? <AppText variant="caption" tone="muted">{k.note}</AppText> : null}
          </View>
        )) : <AppText tone="muted">After each cleaning you see the condition here.</AppText>}
      </Card>

      <Sheet visible={!!pick} onClose={() => setPick(null)} title="Who looks after this home?">
        {pick && team?.people.length ? (
          <>
            {team.people.map((p) => <SwitchRow key={p.uid} title={p.name} value={pick.includes(p.uid)} onChange={(v) => setPick(v ? [...pick, p.uid] : pick.filter((x) => x !== p.uid))} />)}
            <BigButton icon="content-save-outline" label="Save" loading={busy} onPress={() => void save(() => api.put(`/v1/homes/${id}/caretakers`, { uids: pick }), 'Saved', () => setPick(null))} testID="save-caretakers" />
          </>
        ) : <EmptyState icon="account-plus-outline" title="No one has joined yet" body="Share your property code. When they ask to join, say yes and choose Caretaker." action="Open Logins & roles" onAction={() => { setPick(null); router.push('/team'); }} />}
      </Sheet>
      <Sheet visible={!!fix} onClose={() => setFix(null)} title="Something broken?">
        {fix ? (
          <>
            <TextField label="What is broken?" value={fix.title} onChangeText={(v) => setFix({ ...fix, title: v })} error={fields.title} />
            <ChipPicker options={[{ value: 'normal', label: 'Can wait', icon: 'clock-outline' }, { value: 'urgent', label: 'Urgent', icon: 'fire' }]} value={fix.urgent ? 'urgent' : 'normal'} onChange={(v) => setFix({ ...fix, urgent: v === 'urgent' })} />
            <SwitchRow title="Close it for guests" subtitle="Until the repair is marked as done" value={fix.close} onChange={(v) => setFix({ ...fix, close: v })} />
            <BigButton icon="wrench-outline" label="Save" loading={busy} disabled={fix.title.trim().length < 3} disabledReason="Write what is broken" onPress={() => void save(() => api.post(`/v1/homes/units/${fix.roomId}/repairs`, { title: fix.title, urgent: fix.urgent, closeHome: fix.close }), 'Repair noted', () => setFix(null))} testID="save-repair" />
          </>
        ) : null}
      </Sheet>
    </Screen>
  );
}
