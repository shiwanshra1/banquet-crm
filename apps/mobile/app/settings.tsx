import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { SPACE_TYPES } from '@atithi/shared';
import { AppText, BigButton, Card, ChipPicker, ListRow, Pending, Screen, Sheet, Skeleton, TextField } from '@/components';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { invalidate, useApi } from '@/lib/store';
import { formatINR, paiseToInput, rupeesToPaise } from '@/lib/format';
import { useSubmit } from '@/lib/useSubmit';
import type { OrgDetail, Space } from '@/lib/types';

const SPACE_LABEL: Record<string, string> = { hall: 'Hall', lawn: 'Lawn', terrace: 'Terrace', cafe_zone: 'Cafe zone', room_block: 'Room block' };

/** Property details (GST, UPI, hold hours) and halls. Only owners can change them. */
export default function Settings() {
  const { can, reload } = useSession();
  const owner = can('org.manage');
  const { data, error, refresh } = useApi<{ org: OrgDetail }>('/v1/org');
  const { data: sp } = useApi<{ spaces: Space[] }>('/v1/org/spaces');
  const { run, busy, fields } = useSubmit();
  const [f, setF] = useState({ name: '', city: '', phone: '', gstin: '', gst: '', upi: '', hold: '' });
  const [space, setSpace] = useState<{ id?: string; name: string; type: (typeof SPACE_TYPES)[number]; min: string; max: string; plate: string; rent: string } | null>(null);
  useEffect(() => {
    const o = data?.org;
    if (o) setF({ name: o.name, city: o.city, phone: o.phone ?? '', gstin: o.gstin ?? '', gst: String(o.gstPercent), upi: o.upiId ?? '', hold: String(o.holdHours) });
  }, [data]);
  const save = async () => {
    const ok = await run(() => api.patch('/v1/org', { name: f.name, city: f.city, phone: f.phone || undefined, gstin: f.gstin.toUpperCase(), gstPercent: Number(f.gst) || 0, upiId: f.upi, holdHours: Number(f.hold) || 72 }), 'Saved');
    if (ok) {
      invalidate('/v1/org', '/v1/bookings');
      void reload();
    }
  };
  const saveSpace = async () => {
    if (!space) return;
    const body = { name: space.name, type: space.type, capacityMin: Number(space.min) || 0, capacityMax: Number(space.max) || 0, basePlatePaise: rupeesToPaise(space.plate) ?? 0, rentPaise: rupeesToPaise(space.rent) ?? 0 };
    const ok = await run(() => (space.id ? api.patch(`/v1/org/spaces/${space.id}`, body) : api.post('/v1/org/spaces', body)), 'Hall saved');
    if (ok) {
      invalidate('/v1/org/spaces');
      setSpace(null);
    }
  };
  if (!data) return <Screen title="Property"><Pending error={error} onRetry={refresh} shape={['form', 'list']} /></Screen>;
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });
  return (
    <Screen title="Property & halls" footer={owner ? <BigButton icon="content-save-outline" label="Save" onPress={save} loading={busy} /> : undefined}>
      {!owner ? <AppText tone="muted">Only the owner can change these.</AppText> : null}
      <Card title="Property" quiet>
        <View className="gap-2">
          <TextField label="Name" value={f.name} onChangeText={set('name')} editable={owner} error={fields.name} />
          <TextField label="City" value={f.city} onChangeText={set('city')} editable={owner} />
          <TextField label="Phone" value={f.phone} onChangeText={set('phone')} keyboardType="phone-pad" editable={owner} error={fields.phone} />
          <View className="flex-row gap-2">
            <View className="flex-1"><TextField label="GSTIN" value={f.gstin} onChangeText={set('gstin')} autoCapitalize="characters" maxLength={15} editable={owner} error={fields.gstin} /></View>
            <View style={{ width: 96 }}><TextField label="GST %" value={f.gst} onChangeText={set('gst')} keyboardType="decimal-pad" editable={owner} /></View>
          </View>
          <TextField label="UPI ID" value={f.upi} onChangeText={set('upi')} autoCapitalize="none" editable={owner} hint="Shown as a QR on every booking. Money goes straight to you." error={fields.upiId} />
          <TextField label="Soft hold lasts (hours)" value={f.hold} onChangeText={set('hold')} keyboardType="number-pad" editable={owner} />
        </View>
      </Card>
      <Card title="Halls & spaces" right={owner ? <BigButton compact variant="soft" icon="plus" label="Add" onPress={() => setSpace({ name: '', type: 'hall', min: '0', max: '', plate: '', rent: '0' })} /> : undefined}>
        {!sp ? <Skeleton shape={['line']} /> : null}
        {(sp?.spaces ?? []).map((s) => (
          <ListRow key={s.id} icon="door" title={s.name} subtitle={`${SPACE_LABEL[s.type]} · up to ${s.capacityMax} · ${formatINR(s.basePlatePaise)}/plate${s.rentPaise ? ` · rent ${formatINR(s.rentPaise)}` : ''}`} onPress={owner ? () => setSpace({ id: s.id, name: s.name, type: s.type as 'hall', min: String(s.capacityMin), max: String(s.capacityMax), plate: paiseToInput(s.basePlatePaise), rent: paiseToInput(s.rentPaise) }) : undefined} />
        ))}
      </Card>
      <Sheet visible={!!space} onClose={() => setSpace(null)} title={space?.id ? 'Edit hall' : 'Add hall'}>
        {space ? (
          <>
            <TextField label="Name" value={space.name} onChangeText={(v) => setSpace({ ...space, name: v })} />
            <ChipPicker options={SPACE_TYPES.map((t) => ({ value: t, label: SPACE_LABEL[t]! }))} value={space.type} onChange={(v) => setSpace({ ...space, type: v })} scroll />
            <View className="flex-row gap-2">
              <View className="flex-1"><TextField label="Min guests" value={space.min} onChangeText={(v) => setSpace({ ...space, min: v })} keyboardType="number-pad" /></View>
              <View className="flex-1"><TextField label="Max guests" value={space.max} onChangeText={(v) => setSpace({ ...space, max: v })} keyboardType="number-pad" error={fields.capacityMax} /></View>
            </View>
            <View className="flex-row gap-2">
              <View className="flex-1"><TextField label="Plate rate" prefix="₹" value={space.plate} onChangeText={(v) => setSpace({ ...space, plate: v })} keyboardType="decimal-pad" /></View>
              <View className="flex-1"><TextField label="Hall rent" prefix="₹" value={space.rent} onChangeText={(v) => setSpace({ ...space, rent: v })} keyboardType="decimal-pad" /></View>
            </View>
            <BigButton icon="content-save-outline" label="Save hall" onPress={saveSpace} loading={busy} />
          </>
        ) : null}
      </Sheet>
    </Screen>
  );
}
