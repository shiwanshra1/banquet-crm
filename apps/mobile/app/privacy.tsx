import { useState } from 'react';
import { Share } from 'react-native';
import { AppText, BigButton, Card, HoldToConfirm, Screen, SwitchRow } from '@/components';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useSession } from '@/lib/session';
import { useSubmit } from '@/lib/useSubmit';
import { CONSENT_VERSION } from '@/lib/session';

/** DPDP rights: change consent, download everything about me, delete my account. */
export default function Privacy() {
  const { me, reload } = useSession();
  const { signOut } = useAuth();
  const { run, busy } = useSubmit();
  const c = me?.user.consent;
  const [marketing, setMarketing] = useState(!!c?.marketing);
  const [analytics, setAnalytics] = useState(!!c?.analytics);
  const saveConsent = async (m: boolean, a: boolean) => {
    setMarketing(m);
    setAnalytics(a);
    const ok = await run(() => api.post('/v1/me/consent', { version: CONSENT_VERSION, essential: true, marketing: m, analytics: a }), 'Choices saved');
    if (ok) void reload();
  };
  const exportData = async () => {
    const d = await run(() => api.get<unknown>('/v1/me/export'));
    if (d) await Share.share({ message: JSON.stringify(d, null, 2), title: 'My AtithiFlow data' });
  };
  const del = async () => {
    const ok = await run(() => api.del('/v1/me'), 'Account deleted');
    if (ok) await signOut();
  };
  return (
    <Screen title="Privacy & my data">
      <Card title="Optional choices">
        <SwitchRow title="Product updates" value={marketing} onChange={(v) => void saveConsent(v, analytics)} />
        <SwitchRow title="Anonymous usage stats" value={analytics} onChange={(v) => void saveConsent(marketing, v)} />
      </Card>
      <Card title="Download my data" green>
        <AppText variant="caption" tone="muted" className="mb-3">Your profile, properties and your activity log as a file you can save or send.</AppText>
        <BigButton variant="secondary" icon="download-outline" label="Download" onPress={exportData} loading={busy} />
      </Card>
      <Card title="Delete my account">
        <AppText variant="caption" tone="muted" className="mb-3">Removes your login and personal details. Bookings you made stay with the property (the business needs them for GST records). If you are the only owner, add another owner first.</AppText>
        <HoldToConfirm label="Hold to delete my account" holdLabel="Keep holding… this cannot be undone" onConfirm={del} testID="delete-account" />
      </Card>
    </Screen>
  );
}
