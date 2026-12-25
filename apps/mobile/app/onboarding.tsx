import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import Animated, { FadeInRight, FadeOutLeft } from 'react-native-reanimated';
import { SPACE_TYPES, type VenueType } from '@atithi/shared';
import { AppText, BigButton, Card, ChipPicker, Icon, IconTile, Screen, SlideToConfirm, TextField, useShake } from '@/components';
import { color, useTheme } from '@/theme';
import { api } from '@/lib/api';
import { formatINR, rupeesToPaise } from '@/lib/format';
import { useSession } from '@/lib/session';
import { useSubmit } from '@/lib/useSubmit';

const VENUES = [
  { value: 'banquet', label: 'Banquet / marriage hall', icon: 'party-popper' },
  { value: 'cafe', label: 'Cafe / restaurant', icon: 'coffee-outline' },
  { value: 'hotel', label: 'Hotel', icon: 'bed-outline' },
  { value: 'unified', label: 'All-in-one', icon: 'domain' },
] as const;
const SPACE_LABEL: Record<(typeof SPACE_TYPES)[number], string> = { hall: 'Hall', lawn: 'Lawn', terrace: 'Terrace', cafe_zone: 'Cafe zone', room_block: 'Room block' };

interface SpaceDraft {
  name: string;
  type: (typeof SPACE_TYPES)[number];
  capacityMax: string;
  plate: string;
}

/** Step-by-step property setup: details → spaces → checklist (PRD §1A). */
export default function Onboarding() {
  useTheme();
  const { reload } = useSession();
  const { run, fields } = useSubmit();
  const { style: shakeStyle, shake } = useShake();
  const [step, setStep] = useState(0);
  const [done, setDone] = useState(false);
  const [venueType, setVenueType] = useState<VenueType | undefined>();
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [phone, setPhone] = useState('');
  const [gstin, setGstin] = useState('');
  const [gst, setGst] = useState('18');
  const [upi, setUpi] = useState('');
  const [spaces, setSpaces] = useState<SpaceDraft[]>([{ name: 'Main Hall', type: 'hall', capacityMax: '500', plate: '1200' }]);
  const [err, setErr] = useState<Record<string, string>>({});

  const next1 = () => {
    const e: Record<string, string> = {};
    if (!venueType) e.venueType = 'Pick one';
    if (name.trim().length < 2) e.name = 'Enter your property name';
    if (city.trim().length < 2) e.city = 'Enter the city';
    if (gstin && !/^[0-9]{2}[A-Z0-9]{13}$/i.test(gstin)) e.gstin = 'GSTIN has 15 characters';
    if (upi && !/^[\w.-]{2,}@[a-zA-Z]{2,}$/.test(upi)) e.upiId = 'Looks like name@bank';
    setErr(e);
    if (Object.keys(e).length) shake();
    else setStep(2);
  };
  const next2 = () => {
    const bad = spaces.findIndex((s) => s.name.trim().length < 2 || !(Number(s.capacityMax) > 0) || rupeesToPaise(s.plate) === undefined);
    if (bad >= 0) {
      setErr({ [`space${bad}`]: 'Fill name, capacity and plate rate' });
      shake();
      return;
    }
    setErr({});
    setStep(3);
  };
  const create = async () => {
    const ok = await run(() =>
      api.post('/v1/orgs', {
        name, venueType, city, phone: phone || undefined, gstin: gstin.toUpperCase(), gstPercent: Number(gst) || 0, upiId: upi,
        spaces: spaces.map((s) => ({ name: s.name, type: s.type, capacityMin: 0, capacityMax: Number(s.capacityMax), basePlatePaise: rupeesToPaise(s.plate) ?? 0, rentPaise: 0 })),
      }),
    );
    if (ok) {
      setDone(true);
      await reload();
      router.replace('/');
      setTimeout(() => router.push('/setup'), 300);
    }
  };

  const dots = (
    <View className="flex-row justify-center gap-2">
      {[1, 2, 3].map((i) => (
        <View key={i} className={`h-2 rounded-chip ${i <= step ? 'bg-primary-fill' : 'bg-border'}`} style={{ width: i === step ? 28 : 8 }} />
      ))}
    </View>
  );

  if (step === 0)
    return (
      <Screen title="Welcome!" subtitle="Let's set up your property" back={false}>
        <AppText variant="headline" weight="bold">
          How do you want to start?
        </AppText>
        <View className="flex-row gap-2">
          <IconTile icon="store-plus-outline" label="Set up my property" onPress={() => setStep(1)} testID="create" />
          <IconTile icon="account-key-outline" label="Join a property" onPress={() => router.push('/join')} testID="join" />
        </View>
        <Card quiet>
          <AppText variant="caption" tone="muted">
            Owners set up the property once. Staff join with a 6-letter code the owner shares from Menu, Logins & roles.
          </AppText>
        </Card>
      </Screen>
    );

  return (
    <Screen
      title={['', 'Your property', 'Halls & spaces', 'Ready to go'][step]}
      subtitle={`Step ${step} of 3`}
      back={false}
      actions={<BigButton compact variant="soft" icon="arrow-left" label="Back" onPress={() => setStep(step - 1)} />}
      footer={step === 3 ? <SlideToConfirm label="Slide to create property" onConfirm={create} done={done} testID="create-org" /> : <BigButton icon="arrow-right" label="Next" onPress={step === 1 ? next1 : next2} testID="next" />}
    >
      {dots}
      <Animated.View key={step} entering={FadeInRight.springify().damping(18)} exiting={FadeOutLeft.duration(120)} style={[{ gap: 16 }, shakeStyle]}>
        {step === 1 ? (
          <>
            <ChipPicker label="Type of business" options={VENUES} value={venueType} onChange={setVenueType} error={err.venueType} />
            <TextField label="Property name" value={name} onChangeText={setName} placeholder="e.g. Shagun Banquets" error={err.name ?? fields.name} />
            <TextField label="City" value={city} onChangeText={setCity} placeholder="e.g. Lucknow" error={err.city ?? fields.city} />
            <TextField label="Phone (optional)" value={phone} onChangeText={setPhone} keyboardType="phone-pad" error={fields.phone} />
            <View className="flex-row gap-2">
              <View className="flex-1">
                <TextField label="GSTIN (optional)" value={gstin} onChangeText={setGstin} autoCapitalize="characters" maxLength={15} error={err.gstin ?? fields.gstin} />
              </View>
              <View style={{ width: 96 }}>
                <TextField label="GST %" value={gst} onChangeText={setGst} keyboardType="decimal-pad" />
              </View>
            </View>
            <TextField label="UPI ID for payments (optional)" value={upi} onChangeText={setUpi} autoCapitalize="none" placeholder="yourname@okaxis" hint="Guests scan a QR to pay you directly. No fees." error={err.upiId ?? fields.upiId} />
          </>
        ) : null}
        {step === 2 ? (
          <>
            <AppText tone="muted">Add each hall, lawn or area you book separately. You can add more later.</AppText>
            {spaces.map((s, i) => (
              <Card key={i} tag={`Space ${String(i + 1).padStart(2, '0')}`} quiet>
                <View className="gap-2">
                  <TextField label="Name" value={s.name} onChangeText={(v) => setSpaces(spaces.map((x, j) => (j === i ? { ...x, name: v } : x)))} error={err[`space${i}`]} />
                  <ChipPicker options={SPACE_TYPES.map((t) => ({ value: t, label: SPACE_LABEL[t] }))} value={s.type} onChange={(v) => setSpaces(spaces.map((x, j) => (j === i ? { ...x, type: v } : x)))} scroll />
                  <View className="flex-row gap-2">
                    <View className="flex-1">
                      <TextField label="Max guests" value={s.capacityMax} onChangeText={(v) => setSpaces(spaces.map((x, j) => (j === i ? { ...x, capacityMax: v } : x)))} keyboardType="number-pad" />
                    </View>
                    <View className="flex-1">
                      <TextField label="Plate rate" prefix="₹" value={s.plate} onChangeText={(v) => setSpaces(spaces.map((x, j) => (j === i ? { ...x, plate: v } : x)))} keyboardType="decimal-pad" />
                    </View>
                  </View>
                  {spaces.length > 1 ? <BigButton compact variant="soft" icon="delete-outline" label="Remove" onPress={() => setSpaces(spaces.filter((_, j) => j !== i))} /> : null}
                </View>
              </Card>
            ))}
            <BigButton variant="secondary" icon="plus" label="Add another space" onPress={() => setSpaces([...spaces, { name: '', type: 'lawn', capacityMax: '', plate: '' }])} />
          </>
        ) : null}
        {step === 3 ? (
          <Card title={name} tag={`${VENUES.find((v) => v.value === venueType)?.label ?? ''} · ${city}`} quiet>
            {[
              ['GST', gstin ? `${gstin.toUpperCase()} · ${gst}%` : `${gst}% (no GSTIN yet)`],
              ['UPI', upi || 'Not set — add later for QR payments'],
              ...spaces.map((s) => [s.name, `${s.capacityMax} guests · ${formatINR(rupeesToPaise(s.plate) ?? 0)}/plate`]),
            ].map(([k, v]) => (
              <View key={k} className="flex-row items-center gap-2 py-2">
                <Icon name="check-circle" size={22} color={color.success} />
                <View className="flex-1">
                  <AppText weight="medium">{k}</AppText>
                  <AppText variant="caption" tone="muted">
                    {v}
                  </AppText>
                </View>
              </View>
            ))}
            <AppText variant="caption" tone="muted" className="mt-2">
              After this: add your first lead, invite your team, and add kitchen items.
            </AppText>
          </Card>
        ) : null}
      </Animated.View>
    </Screen>
  );
}
