import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import Animated, { FadeInRight, FadeOutLeft } from 'react-native-reanimated';
import { SPACE_TYPES, type VenueType } from '@atithi/shared';
import { AppText, BigButton, Card, ChipPicker, Icon, IconTile, Screen, SlideToConfirm, TextField, useShake } from '@/components';
import { calm } from '@/components/motion/calm';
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
  { value: 'airbnb', label: 'Airbnb / homestay', icon: 'home-heart' },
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
  const { reload, switchOrg, me } = useSession();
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
  const [homes, setHomes] = useState([{ name: '', rate: '', sleeps: '4' }]);
  const isHomes = venueType === 'airbnb';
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
    if (isHomes) {
      const i = homes.findIndex((h, j) => h.name.trim().length < 2 || !rupeesToPaise(h.rate) || !(Number(h.sleeps) > 0) || homes.findIndex((x) => x.name.trim().toLowerCase() === h.name.trim().toLowerCase()) !== j);
      setErr(i >= 0 ? { [`home${i}`]: 'Write a different name for each home, and a price' } : {});
      if (i >= 0) shake();
      else setStep(3);
      return;
    }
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
      api.post<{ id: string }>('/v1/orgs', {
        name, venueType, city, phone: phone || undefined, gstin: gstin.toUpperCase(), gstPercent: Number(gst) || 0, upiId: upi,
        spaces: isHomes ? [] : spaces.map((s) => ({ name: s.name, type: s.type, capacityMin: 0, capacityMax: Number(s.capacityMax), basePlatePaise: rupeesToPaise(s.plate) ?? 0, rentPaise: 0 })),
      }),
    );
    if (ok) {
      setDone(true);
      if (isHomes) {
        // The new property has to be the open one before its homes are added.
        switchOrg(ok.id);
        for (const h of homes) await run(() => api.post('/v1/homes', { name: h.name.trim(), units: [{ name: 'Whole home', sleeps: Number(h.sleeps), ratePaise: rupeesToPaise(h.rate) }] }));
        await reload();
        router.replace('/');
        return;
      }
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
        {me?.admin ? <BigButton variant="secondary" icon="shield-crown-outline" label="Super admin" onPress={() => router.push('/admin')} testID="open-admin" /> : null}
        <Card quiet>
          <AppText variant="caption" tone="muted">
            Owners set up the property once. Staff join with a 6-letter code the owner shares from Menu, Logins & roles.
          </AppText>
        </Card>
      </Screen>
    );

  return (
    <Screen
      title={['', 'Your property', isHomes ? 'Your homes' : 'Halls & spaces', 'Ready to go'][step]}
      subtitle={`Step ${step} of 3`}
      back={false}
      actions={<BigButton compact variant="soft" icon="arrow-left" label="Back" onPress={() => setStep(step - 1)} />}
      footer={step === 3 ? <SlideToConfirm label="Slide to create property" onConfirm={create} done={done} testID="create-org" /> : <BigButton icon="arrow-right" label="Next" onPress={step === 1 ? next1 : next2} testID="next" />}
    >
      {dots}
      <Animated.View key={step} entering={calm(new FadeInRight())} exiting={FadeOutLeft.duration(120)} style={[{ gap: 16 }, shakeStyle]}>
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
        {step === 2 && isHomes ? (
          <>
            <AppText tone="muted">Add each flat, villa or house you let. If you let single rooms, add them later from Menu, Add a home.</AppText>
            {homes.map((h, i) => {
              const change = (x: Partial<typeof h>) => setHomes(homes.map((o, j) => (j === i ? { ...o, ...x } : o)));
              return (
                <Card key={i} tag={`Home ${i + 1}`} quiet>
                  <View className="gap-2">
                    <TextField label="Name of the home" value={h.name} onChangeText={(v) => change({ name: v })} placeholder="e.g. Lake Villa" error={err[`home${i}`]} testID={`home-${i}`} />
                    <View className="flex-row gap-2">
                      <View className="flex-1"><TextField label="Price per night" prefix="₹" value={h.rate} onChangeText={(v) => change({ rate: v })} keyboardType="decimal-pad" /></View>
                      <View className="flex-1"><TextField label="Sleeps" value={h.sleeps} onChangeText={(v) => change({ sleeps: v })} keyboardType="number-pad" /></View>
                    </View>
                    {homes.length > 1 ? <BigButton compact variant="soft" icon="delete-outline" label="Remove" onPress={() => setHomes(homes.filter((_, j) => j !== i))} /> : null}
                  </View>
                </Card>
              );
            })}
            <BigButton variant="secondary" icon="plus" label="Add another home" onPress={() => setHomes([...homes, { name: '', rate: '', sleeps: '4' }])} />
          </>
        ) : null}
        {step === 2 && !isHomes ? (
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
              ['GST', isHomes && !gstin ? 'Not added to bills (no GSTIN)' : gstin ? `${gstin.toUpperCase()} · ${gst}%` : `${gst}% (no GSTIN yet)`],
              ['UPI', upi || 'Not set — add later for QR payments'],
              ...(isHomes ? homes.map((h) => [h.name, `${formatINR(rupeesToPaise(h.rate) ?? 0)} a night`]) : []),
              ...(isHomes ? [] : spaces).map((s) => [s.name, `${s.capacityMax} guests · ${formatINR(rupeesToPaise(s.plate) ?? 0)}/plate`]),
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
              {isHomes ? 'After this: share your property code with your caretakers, and join your Airbnb calendar.' : 'After this: add your first lead, invite your team, and add kitchen items.'}
            </AppText>
          </Card>
        ) : null}
      </Animated.View>
    </Screen>
  );
}
