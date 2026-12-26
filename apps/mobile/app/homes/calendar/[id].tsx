import { useState } from 'react';
import { Share, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { HOME_SITE_LABEL } from '@atithi/shared';
import { AppText, Badge, BigButton, Card, Pending, Screen, TextField, useToast } from '@/components';
import { useTheme } from '@/theme';
import { api } from '@/lib/api';
import { useApi } from '@/lib/store';
import { ago } from '@/lib/labels3';
import { homesChanged, placeOf, syncCalendars, type HomeDetail, type HomesToday } from '@/lib/homes';
import { useSubmit } from '@/lib/useSubmit';

const SITES = ['airbnb', 'booking', 'other'] as const;

/** Joins one home to its calendars on Airbnb and Booking.com, both ways, so the same night is not sold twice. */
export default function CalendarLinks() {
  useTheme();
  const toast = useToast();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: all, error, refresh } = useApi<HomesToday>('/v1/homes');
  const home = all?.homes.find((h) => h.units.some((u) => u.roomId === id));
  const { data: d, error: err2, refresh: again } = useApi<HomeDetail>(home ? `/v1/homes/${home.id}` : null);
  const { run, busy, fields } = useSubmit();
  const [draft, setDraft] = useState<Record<string, string>>({});
  const u = d?.units.find((x) => x.roomId === id);
  if (!d || !u) return <Screen title="Calendar links"><Pending error={error ?? err2} onRetry={() => { refresh(); again(); }} shape={['text', 'cards']} /></Screen>;
  const sync = async () => {
    const r = await run(syncCalendars);
    if (r) toast({ message: r.problem || `New: ${r.added} · Changed: ${r.changed} · Cancelled: ${r.cancelled}`, tone: r.problem ? 'error' : undefined });
    homesChanged();
  };
  const save = async (site: string) => {
    if (!(await run(() => api.put(`/v1/homes/units/${id}/calendar`, { site, url: (draft[site] ?? '').trim() }), 'Saved'))) return;
    setDraft(({ [site]: _gone, ...rest }) => rest);
    await sync();
  };
  return (
    <Screen title="Calendar links" subtitle={placeOf(d.home.name, u.name, d.units.length === 1)} onRefresh={() => { refresh(); again(); }} footer={u.calendars?.length ? <BigButton icon="calendar-sync" label="Read the calendars now" onPress={sync} loading={busy} testID="sync-now" /> : null}>
      <Card quiet title="How it works">
        <AppText variant="caption" tone="muted">1. On Airbnb open Calendar, Availability, Connect calendars. Copy its link and paste it here.</AppText>
        <AppText variant="caption" tone="muted">2. Send our link to Airbnb in the same place.</AppText>
        <AppText variant="caption" tone="muted">Airbnb gives only the dates, not the guest’s name or the money. You add those here. Sites can take a few hours to read a change, so check before you say yes to a phone booking.</AppText>
      </Card>
      {SITES.map((s) => {
        const k = u.calendars?.find((x) => x.site === s);
        const text = draft[s] ?? k?.url ?? '';
        return (
          <Card key={s} title={HOME_SITE_LABEL[s]} right={k ? <Badge tone={k.problem ? 'danger' : 'green'} label={k.problem ? 'Look here' : k.syncedAt ? `Read: ${ago(k.syncedAt)}` : 'Not read yet'} /> : undefined}>
            <View className="gap-2">
              {k?.problem ? <AppText variant="caption" tone="danger">{k.problem}</AppText> : null}
              <TextField label={`Paste the ${HOME_SITE_LABEL[s]} link`} value={text} onChangeText={(v) => setDraft({ ...draft, [s]: v })} autoCapitalize="none" autoCorrect={false} keyboardType="url" error={draft[s] !== undefined ? fields.url : undefined} testID={`link-${s}`} />
              {draft[s] !== undefined && draft[s] !== (k?.url ?? '') ? <BigButton compact icon="content-save-outline" label={draft[s] ? 'Save link' : 'Remove link'} onPress={() => void save(s)} loading={busy} testID={`save-${s}`} /> : null}
              <BigButton compact variant="soft" icon="share-variant" label={`Send our link to ${HOME_SITE_LABEL[s]}`} onPress={() => void Share.share({ message: `${u.share}/${s}.ics` })} />
            </View>
          </Card>
        );
      })}
    </Screen>
  );
}
