import { useEffect, useState } from 'react';
import { Linking, View } from 'react-native';
import { router } from 'expo-router';
import { addDays, ENQUIRY_CHANNELS, ENQUIRY_OUTCOMES, ENQUIRY_PURPOSES, EVENT_PURPOSES, todayIST, type IsoDate } from '@atithi/shared';
import { AppText, Badge, BigButton, Card, ChipPicker, DateField, EmptyState, ErrorBanner, HeaderIcon, ListRow, Pending, Screen, Segmented, Sheet, SwitchRow, TextField } from '@/components';
import { color, useTheme } from '@/theme';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { invalidate, useApi } from '@/lib/store';
import { dateLabel, rupeesToPaise } from '@/lib/format';
import { useAddParam } from '@/lib/links';
import { useSubmit } from '@/lib/useSubmit';
import { ago, CHANNEL_ICON, CHANNEL_LABEL, OUTCOME_LABEL, OUTCOME_TONE, PURPOSE_ICON, PURPOSE_LABEL } from '@/lib/labels3';
import type { Enquiry, Returning } from '@/lib/types3';
import type { IconName } from '@/components';

type Form = { channel?: string; purpose?: string; outcome?: string; name: string; phone: string; forDate?: IsoDate; partySize: string; roomsWanted: string; budget: string; competitorNote: string; note: string; followUpOn?: IsoDate; makeLead: boolean };
const blank = (): Form => ({ channel: 'call_in', name: '', phone: '', partySize: '', roomsWanted: '', budget: '', competitorNote: '', note: '', makeLead: true });

/** Every call, walk-in and message: log in three taps, follow up on time, see what was lost. */
export default function Enquiries() {
  useTheme();
  const { can } = useSession();
  const [tab, setTab] = useState<'today' | 'follow' | 'all'>('today');
  const today = todayIST();
  const { data, error, refresh, refreshing } = useApi<{ enquiries: Enquiry[] }>(tab === 'follow' ? null : `/v1/enquiries?${tab === 'today' ? `from=${today}&to=${today}` : `from=${addDays(today, -30)}`}`);
  const { data: fu } = useApi<{ followUps: Enquiry[] }>('/v1/enquiries/follow-ups');
  const [form, setForm] = useState<Form | null>(null);
  const [open, setOpen] = useState<Enquiry | null>(null);
  const [back, setBack] = useState<Returning | null>(null);
  const { run, busy, fields } = useSubmit();
  const after = () => invalidate('/v1/enquiries', '/v1/command', '/v1/leads');

  useAddParam(() => setForm(blank()));

  // Returning guest? Look the number up as soon as it is complete.
  const phone = form?.phone.replace(/\D/g, '').slice(-10) ?? '';
  useEffect(() => {
    setBack(null);
    if (!/^[6-9]\d{9}$/.test(phone)) return;
    let alive = true;
    api.get<{ returning: Returning | null }>(`/v1/enquiries/lookup?phone=${phone}`).then((r) => alive && setBack(r.returning)).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [phone]);

  const save = async () => {
    if (!form?.channel || !form.purpose || !form.outcome) return;
    const r = await run(
      () => api.post<{ id: string; leadId?: string }>('/v1/enquiries', {
        channel: form.channel, purpose: form.purpose, outcome: form.outcome, name: form.name, phone: phone || undefined, forDate: form.forDate,
        partySize: Number(form.partySize) || undefined, roomsWanted: Number(form.roomsWanted) || undefined, budgetPaise: rupeesToPaise(form.budget),
        competitorNote: form.competitorNote, note: form.note, followUpOn: form.outcome === 'follow_up' ? form.followUpOn ?? addDays(today, 1) : undefined,
        makeLead: form.makeLead && EVENT_PURPOSES.includes(form.purpose as never) && can('crm.manage'),
      }),
      'Enquiry saved',
    );
    if (r) {
      after();
      setForm(null);
    }
  };
  const update = async (e: Enquiry, body: Record<string, unknown>, ok: string) => {
    if (await run(() => api.patch(`/v1/enquiries/${e.id}`, body), ok)) {
      after();
      setOpen(null);
    }
  };
  const toLead = async (e: Enquiry) => {
    const r = await run(() => api.post<{ leadId: string }>(`/v1/enquiries/${e.id}/to-lead`), 'Added to leads');
    if (r) {
      after();
      setOpen(null);
      router.push(`/lead/${r.leadId}` as never);
    }
  };

  const list = tab === 'follow' ? fu?.followUps : data?.enquiries;
  const sales = form?.purpose && !['complaint', 'job', 'vendor', 'other'].includes(form.purpose);
  return (
    <Screen
      title="Enquiries"
      subtitle="Calls, walk-ins and messages"
      onRefresh={refresh}
      refreshing={refreshing}
      actions={can('approvals.manage') || can('reports.view') ? <HeaderIcon icon="chart-box-outline" label="Enquiry stats" onPress={() => router.push('/enquiries/stats')} /> : null}
      footer={<BigButton icon="phone-plus-outline" label="Log an enquiry" onPress={() => setForm(blank())} testID="log-enquiry" />}
    >
      <Segmented options={[{ value: 'today', label: 'Today' }, { value: 'follow', label: `Follow up${fu?.followUps.length ? ` (${fu.followUps.length})` : ''}` }, { value: 'all', label: '30 days' }]} value={tab} onChange={setTab} />
      <ErrorBanner error={list ? error : null} onRetry={refresh} />
      {!list ? <Pending error={error} onRetry={refresh} shape={['list']} /> : !list.length ? (
        <EmptyState icon="phone-in-talk-outline" title={tab === 'follow' ? 'No follow-ups due' : 'Nothing logged yet'} body="Log every call and walk-in — even “just asking the price”. It shows what you are losing." />
      ) : (
        <Card>
          {list.map((e) => (
            <ListRow
              key={e.id}
              icon={(PURPOSE_ICON[e.purpose] ?? 'dots-horizontal') as IconName}
              iconBg={e.outcome === 'booked' ? color.successSoft : e.outcome === 'unavailable' || e.outcome === 'too_expensive' ? color.dangerSoft : color.primarySoft}
              iconColor={e.outcome === 'booked' ? color.success : e.outcome === 'unavailable' || e.outcome === 'too_expensive' ? color.danger : color.primary}
              title={`${e.name || 'Unknown'} · ${PURPOSE_LABEL[e.purpose] ?? e.purpose}`}
              subtitle={`${CHANNEL_LABEL[e.channel] ?? e.channel} · ${ago(e.createdAt)}${e.byName ? ` · ${e.byName}` : ''}${e.followUpOn && e.status === 'open' ? ` · call ${dateLabel(e.followUpOn)}` : ''}`}
              right={<Badge tone={OUTCOME_TONE[e.outcome] ?? 'grey'} label={e.voided ? 'Voided' : OUTCOME_LABEL[e.outcome] ?? e.outcome} />}
              onPress={() => setOpen(e)}
            />
          ))}
        </Card>
      )}

      <Sheet visible={!!form} onClose={() => setForm(null)} title="Log an enquiry">
        {form ? (
          <>
            <ChipPicker label="1 · How did they reach us?" options={ENQUIRY_CHANNELS.map((c) => ({ value: c, label: CHANNEL_LABEL[c] ?? c }))} value={form.channel} onChange={(v) => setForm({ ...form, channel: v })} scroll />
            <ChipPicker label="2 · What for?" options={ENQUIRY_PURPOSES.map((c) => ({ value: c, label: PURPOSE_LABEL[c] ?? c }))} value={form.purpose} onChange={(v) => setForm({ ...form, purpose: v })} scroll error={fields.purpose} />
            <ChipPicker label="3 · What happened?" options={ENQUIRY_OUTCOMES.map((c) => ({ value: c, label: OUTCOME_LABEL[c] ?? c }))} value={form.outcome} onChange={(v) => setForm({ ...form, outcome: v })} scroll error={fields.outcome} />
            <View className="flex-row gap-2">
              <View className="flex-1"><TextField label="Mobile" prefix="+91" value={form.phone} onChangeText={(v) => setForm({ ...form, phone: v })} keyboardType="phone-pad" error={fields.phone} /></View>
              <View className="flex-1"><TextField label="Name" value={form.name} onChangeText={(v) => setForm({ ...form, name: v })} /></View>
            </View>
            {back && (back.enquiries || back.stays || back.leads || back.orders) ? (
              <View className="flex-row items-center gap-2 rounded-tile bg-success-soft px-4 py-2">
                <Badge tone="green" icon="account-heart-outline" label="Returning" />
                <AppText variant="caption" className="flex-1">{back.name ? `${back.name}: ` : ''}{back.stays} stays · {back.leads} event enquiries · {back.enquiries} calls before</AppText>
              </View>
            ) : null}
            {sales ? (
              <>
                <DateField label="For date" value={form.forDate} onChange={(d) => setForm({ ...form, forDate: d })} />
                <View className="flex-row gap-2">
                  <View className="flex-1"><TextField label={form.purpose === 'room' ? 'Rooms' : 'Guests'} value={form.purpose === 'room' ? form.roomsWanted : form.partySize} onChangeText={(v) => setForm(form.purpose === 'room' ? { ...form, roomsWanted: v } : { ...form, partySize: v })} keyboardType="number-pad" /></View>
                  <View className="flex-1"><TextField label="Their budget" prefix="₹" value={form.budget} onChangeText={(v) => setForm({ ...form, budget: v })} keyboardType="decimal-pad" /></View>
                </View>
              </>
            ) : null}
            {form.outcome === 'follow_up' ? <DateField label="Call back on" value={form.followUpOn ?? addDays(today, 1)} onChange={(d) => setForm({ ...form, followUpOn: d })} /> : null}
            {form.outcome === 'too_expensive' || form.outcome === 'unavailable' ? <TextField label="Which other place? (optional)" value={form.competitorNote} onChangeText={(v) => setForm({ ...form, competitorNote: v })} /> : null}
            <TextField label="Note" value={form.note} onChangeText={(v) => setForm({ ...form, note: v })} multiline />
            {form.purpose && EVENT_PURPOSES.includes(form.purpose as never) && can('crm.manage') ? <SwitchRow title="Add to banquet leads" subtitle="So sales can follow it in the pipeline" value={form.makeLead} onChange={(v) => setForm({ ...form, makeLead: v })} /> : null}
            <BigButton icon="content-save-outline" label="Save" onPress={save} loading={busy} disabled={!form.channel || !form.purpose || !form.outcome} disabledReason="Pick the three answers above" />
          </>
        ) : null}
      </Sheet>

      <Sheet visible={!!open} onClose={() => setOpen(null)} title={open ? `${open.name || 'Unknown'} · ${PURPOSE_LABEL[open.purpose] ?? ''}` : ''}>
        {open ? (
          <>
            <View className="flex-row flex-wrap gap-2">
              <Badge tone="blue" icon={(CHANNEL_ICON[open.channel] ?? 'phone') as IconName} label={CHANNEL_LABEL[open.channel] ?? open.channel} />
              <Badge tone={OUTCOME_TONE[open.outcome] ?? 'grey'} label={OUTCOME_LABEL[open.outcome] ?? open.outcome} />
              {open.forDate ? <Badge tone="lavender" label={`For ${dateLabel(open.forDate)}`} /> : null}
            </View>
            {open.note ? <AppText tone="muted">{open.note}</AppText> : null}
            {open.phone ? <BigButton variant="soft" icon="phone-outline" label={`Call ${open.phone}`} onPress={() => void Linking.openURL(`tel:${open.phone}`)} /> : null}
            {open.status === 'open' ? (
              <>
                <AppText variant="label" weight="medium" tone="muted">Update the result</AppText>
                <View className="flex-row flex-wrap gap-2">
                  {(['booked', 'follow_up', 'too_expensive', 'unavailable'] as const).map((o) => (
                    <BigButton key={o} compact variant={o === 'booked' ? 'success' : 'soft'} label={OUTCOME_LABEL[o]!} onPress={() => void update(open, { outcome: o, status: o === 'follow_up' ? 'open' : 'closed', followUpOn: o === 'follow_up' ? addDays(today, 1) : null }, 'Updated')} />
                  ))}
                </View>
              </>
            ) : null}
            {EVENT_PURPOSES.includes(open.purpose as never) && can('crm.manage') ? (
              open.leadId ? <BigButton variant="secondary" icon="account-arrow-right-outline" label="Open the lead" onPress={() => { setOpen(null); router.push(`/lead/${open.leadId}` as never); }} />
              : <BigButton variant="secondary" icon="account-plus-outline" label="Add to banquet leads" onPress={() => void toLead(open)} loading={busy} />
            ) : null}
            {open.purpose === 'room' && can('rooms.manage') ? <BigButton variant="secondary" icon="bed-outline" label="Reserve a room" onPress={() => { setOpen(null); router.push('/rooms'); }} /> : null}
          </>
        ) : null}
      </Sheet>
    </Screen>
  );
}
