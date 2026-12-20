import { useState } from 'react';
import { router } from 'expo-router';
import { AppText, BigButton, Card, Screen, TextField } from '@/components';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useSubmit } from '@/lib/useSubmit';

export default function Join() {
  const [code, setCode] = useState('');
  const { reload, switchOrg } = useSession();
  const { run, busy, fields } = useSubmit();
  const [err, setErr] = useState<string>();
  const join = async () => {
    if (!/^[A-Z0-9]{6}$/.test(code)) return setErr('The code has 6 letters or numbers');
    setErr(undefined);
    const r = await run(() => api.post<{ orgId: string }>('/v1/orgs/join', { code }), 'Welcome to the team!');
    if (r) {
      switchOrg(r.orgId);
      await reload();
      router.replace('/');
    }
  };
  return (
    <Screen title="Join your team" footer={<BigButton icon="account-plus-outline" label="Join" onPress={join} loading={busy} />}>
      <Card green>
        <AppText tone="muted">Ask your manager for the 6-letter team code (More → Team → Invite). Each code works once and lasts 7 days.</AppText>
      </Card>
      <TextField label="Team code" value={code} onChangeText={(v) => setCode(v.toUpperCase().replace(/[^A-Z0-9]/g, ''))} maxLength={6} autoCapitalize="characters" autoFocus placeholder="ABC234" style={{ fontSize: 28, letterSpacing: 8, fontFamily: 'NotoSans-Bold' }} error={err ?? fields.code} />
    </Screen>
  );
}
