import { useState } from 'react';
import { View } from 'react-native';
import { AppText, Card, Divider, Icon, Screen, SlideToConfirm, SwitchRow } from '@/components';
import { color, useTheme } from '@/theme';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useAuth } from '@/lib/auth';
import { useSubmit } from '@/lib/useSubmit';

import { CONSENT_VERSION } from '@/lib/session';

const COLLECT = [
  { icon: 'account-outline', title: 'Your account', body: 'Name and email from Google, to sign you in and show who did what.' },
  { icon: 'calendar-account-outline', title: 'Bookings and leads', body: "Your clients' names, phone numbers, event dates and payments — to run your venue. You are the owner of this data." },
  { icon: 'food-variant', title: 'Kitchen stock', body: 'Items, quantities, purchases and wastage — to plan stock for events.' },
  { icon: 'shield-lock-outline', title: 'Activity log', body: 'Who created, changed or cancelled something, and when — to keep things honest. AtithiFlow sees who opened the app and when, to help you, but never your guests or money.' },
] as const;

/** DPDP / GDPR consent right after sign-in: what we keep and why, optional toggles, rights. */
export default function Consent() {
  useTheme();
  const { reload } = useSession();
  const { signOut } = useAuth();
  const [marketing, setMarketing] = useState(false);
  const [analytics, setAnalytics] = useState(true);
  const [done, setDone] = useState(false);
  const { run } = useSubmit();
  const accept = async () => {
    const ok = await run(() => api.post('/v1/me/consent', { version: CONSENT_VERSION, essential: true, marketing, analytics }));
    if (ok) {
      setDone(true);
      await reload();
    }
  };
  return (
    <Screen title="Your data, your choice" subtitle="India DPDP Act 2023 · GDPR" back={false} footer={<SlideToConfirm label="Slide to agree" onConfirm={accept} done={done} testID="agree" />}>
      <Card tag="01 · What we keep" title="Needed to run the app">
        {COLLECT.map((c, i) => (
          <View key={c.title}>
            {i ? <Divider /> : null}
            <View className="flex-row gap-2 py-2">
              <Icon name={c.icon} size={24} color={color.primary} />
              <View className="flex-1">
                <AppText weight="bold">{c.title}</AppText>
                <AppText variant="caption" tone="muted">
                  {c.body}
                </AppText>
              </View>
            </View>
          </View>
        ))}
      </Card>
      <Card tag="02 · Optional" title="You can change these any time">
        <SwitchRow title="Product updates" subtitle="Occasional tips and new features by email." value={marketing} onChange={setMarketing} />
        <Divider />
        <SwitchRow title="Anonymous usage stats" subtitle="Which screens are used, never client names or amounts." value={analytics} onChange={setAnalytics} />
      </Card>
      <Card tag="03 · Your rights" quiet>
        <AppText variant="caption" tone="muted">
          Download all your data or delete your account from Menu, Privacy & my data. Data is stored in Cloudflare (India-friendly, encrypted) and is never sold. Sign-in is by Google (Firebase).
        </AppText>
      </Card>
      <AppText variant="caption" tone="primary" weight="bold" className="text-center" onPress={() => void signOut()}>
        Not now — sign out
      </AppText>
    </Screen>
  );
}
