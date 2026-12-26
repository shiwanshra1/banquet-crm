import { useEffect, useState } from 'react';
import { BigButton, Pending, Screen, TextField } from '@/components';
import { useTheme } from '@/theme';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { invalidate, useApi } from '@/lib/store';
import { useSubmit } from '@/lib/useSubmit';
import type { OrgDetail } from '@/lib/types';

/** Name, phone, UPI and GSTIN of an Airbnb business. */
export default function HomeSettings() {
  useTheme();
  const { reload } = useSession();
  const { data, error, refresh } = useApi<{ org: OrgDetail }>('/v1/org');
  const { run, busy, fields } = useSubmit();
  const [f, setF] = useState<{ name: string; city: string; phone: string; upiId: string; gstin: string } | null>(null);
  useEffect(() => {
    if (data && !f) setF({ name: data.org.name, city: data.org.city, phone: data.org.phone ?? '', upiId: data.org.upiId ?? '', gstin: data.org.gstin ?? '' });
  }, [data, f]);
  if (!f) return <Screen title="Business details"><Pending error={error} onRetry={refresh} shape={['form']} /></Screen>;
  const save = async () => {
    if (await run(() => api.patch('/v1/org', { ...f, phone: f.phone || undefined, gstin: f.gstin.toUpperCase() }), 'Saved')) { invalidate('/v1/org', '/v1/homes'); await reload(); }
  };
  return (
    <Screen title="Business details" footer={<BigButton icon="content-save-outline" label="Save" onPress={save} loading={busy} disabled={f.name.trim().length < 2} disabledReason="Write the name" />}>
      <TextField label="Name" value={f.name} onChangeText={(name) => setF({ ...f, name })} error={fields.name} />
      <TextField label="City" value={f.city} onChangeText={(city) => setF({ ...f, city })} error={fields.city} />
      <TextField label="Phone" value={f.phone} onChangeText={(phone) => setF({ ...f, phone })} keyboardType="phone-pad" error={fields.phone} />
      <TextField label="UPI ID" value={f.upiId} onChangeText={(upiId) => setF({ ...f, upiId })} autoCapitalize="none" error={fields.upiId} />
      <TextField label="GSTIN (optional)" value={f.gstin} onChangeText={(gstin) => setF({ ...f, gstin })} autoCapitalize="characters" maxLength={15} hint="GST is added to bills only when this is filled" error={fields.gstin} />
    </Screen>
  );
}
