import { useEffect, useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText, Card, EmptyState, ErrorBanner, Icon, Pending, PressScale, SearchBox, Segmented, TierBadge } from '@/components';
import { color, useTheme } from '@/theme';
import { callPhone, whatsApp } from '@/lib/links';
import { useApi } from '@/lib/store';
import { dateLabel, EVENT_LABEL, formatINRShort, SOURCE_LABEL, STAGE_LABEL } from '@/lib/format';
import type { LeadWithScore } from '@/lib/types';

const FILTERS = [
  { value: 'open', label: 'Open' },
  { value: 'new', label: 'New' },
  { value: 'won', label: 'Won' },
  { value: 'lost', label: 'Lost' },
] as const;

function LeadCard({ l }: { l: LeadWithScore }) {
  useTheme();
  return (
    <Card onPress={() => router.push(`/lead/${l.id}`)} testID={`lead-${l.id}`}>
      <View className="flex-row items-start gap-2">
        <View className="flex-1 gap-1">
          <AppText variant="tag" tone="muted" caps>
            {EVENT_LABEL[l.eventType]} · {SOURCE_LABEL[l.source]} · {STAGE_LABEL[l.stage]}
          </AppText>
          <AppText variant="bodyLg" weight="bold" numberOfLines={1}>
            {l.name}
          </AppText>
          <AppText variant="caption" tone="muted">
            {[l.eventDate ? dateLabel(l.eventDate) : 'Date not fixed', l.guests ? `${l.guests} pax` : null, l.budgetPaise ? formatINRShort(l.budgetPaise) : null].filter(Boolean).join(' · ')}
          </AppText>
        </View>
        <TierBadge tier={l.score.tier} score={l.score.score} />
      </View>
      <View className="mt-2 flex-row gap-2">
        <PressScale tick onPress={() => callPhone(l.phone)} accessibilityRole="button" accessibilityLabel={`Call ${l.name}`} className="flex-1 flex-row items-center justify-center gap-2 rounded-button bg-primary-soft" style={{ minHeight: 48 }}>
          <Icon name="phone-outline" size={20} color={color.primary} />
          <AppText variant="label" weight="bold" tone="primary">Call</AppText>
        </PressScale>
        <PressScale tick onPress={() => whatsApp(l.phone)} accessibilityRole="button" accessibilityLabel={`WhatsApp ${l.name}`} className="flex-1 flex-row items-center justify-center gap-2 rounded-button bg-success-soft" style={{ minHeight: 48 }}>
          <Icon name="whatsapp" size={20} color={color.success} />
          <AppText variant="label" weight="bold" tone="success">WhatsApp</AppText>
        </PressScale>
      </View>
    </Card>
  );
}

/** Leads sorted hot → cold, with one-tap call / WhatsApp. */
export default function Leads() {
  useTheme();
  const insets = useSafeAreaInsets();
  const [stage, setStage] = useState<(typeof FILTERS)[number]['value']>('open');
  const [q, setQ] = useState('');
  const [sent, setSent] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setSent(q.trim().length >= 2 ? q.trim() : ''), 350);
    return () => clearTimeout(t);
  }, [q]);
  const path = `/v1/leads?stage=${stage}${sent ? `&q=${encodeURIComponent(sent)}` : ''}`;
  const { data, error, refreshing, refresh } = useApi<{ leads: LeadWithScore[] }>(path);
  const list = [...(data?.leads ?? [])].sort((a, b) => b.score.score - a.score.score);
  return (
    <View className="flex-1 bg-background" style={{ paddingTop: insets.top + 8 }}>
      <View className="gap-2 px-4 pb-2">
        <View className="flex-row items-center">
          <AppText variant="headline" weight="bold" className="flex-1">
            Leads
          </AppText>
          <PressScale tick onPress={() => router.push('/lead/new')} accessibilityRole="button" accessibilityLabel="New lead" className="h-12 w-12 items-center justify-center rounded-chip bg-primary-fill">
            <Icon name="plus" size={26} color={color.onPrimary} />
          </PressScale>
        </View>
        <SearchBox value={q} onChange={setQ} placeholder="Name or phone" testID="lead-search" />
        <Segmented options={FILTERS} value={stage} onChange={setStage} />
      </View>
      <FlatList
        data={list}
        keyExtractor={(l) => l.id}
        renderItem={({ item }) => <LeadCard l={item} />}
        contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 140 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[color.primaryFill]} />}
        ListHeaderComponent={<ErrorBanner error={data ? error : null} onRetry={refresh} />}
        ListEmptyComponent={!data ? <Pending error={error} onRetry={refresh} shape={['leads']} /> : <EmptyState icon="account-search-outline" title="No leads here" body="Paste a WhatsApp message and the form fills itself." action="Add lead" onAction={() => router.push('/lead/new')} />}
      />
    </View>
  );
}
