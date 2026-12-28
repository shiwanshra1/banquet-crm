import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { AppText, BigButton, Card, Icon, IconTile, QrCode, Scanner, Screen, Sheet, Skeleton, TextField, useShake } from '@/components';
import { calm } from '@/components/motion/calm';
import { color, useTheme } from '@/theme';
import { api } from '@/lib/api';
import { hhmm } from '@/lib/labels3';
import { invalidate, useApi } from '@/lib/store';
import type { MyDay } from '@/lib/types';
import { useSubmit } from '@/lib/useSubmit';

/** Staff type the 6-digit code shown on the manager's phone. First time today = check in, next = check out. */
export default function CheckIn() {
  useTheme();
  const { data: my, loading } = useApi<MyDay>('/v1/hr/me');
  const want = my?.next === 'out' ? 'out' : 'in';
  const { style: wobble, shake } = useShake();
  const [code, setCode] = useState('');
  const { run, busy, fields } = useSubmit();
  const [scan, setScan] = useState(false);
  const [card, setCard] = useState<{ name: string; code: string } | null>(null);
  const showCard = async () => {
    const b = await run(() => api.get<{ name: string; code: string }>('/v1/hr/badge'));
    if (b) setCard(b);
  };
  const scanned = (v: string) => {
    const c = /^AFC\.(\d{6})$/.exec(v)?.[1];
    setScan(false);
    if (c) void go(c);
    else shake();
  };
  const [done, setDone] = useState<{ action: 'in' | 'out'; at: string; name: string } | null>(null);
  /** After a check-out, coming back the same day checks in again and keeps the gap as a break. */
  const go = async (typed = code) => {
    const r = await run(() => api.post<{ action: 'in' | 'out'; at: string; name: string }>('/v1/hr/checkin', { code: typed, want }));
    if (r) {
      setDone(r);
      invalidate('/v1/hr', '/v1/dashboard');
    } else {
      shake();
      setCode('');
    }
  };
  if (done)
    return (
      <Screen title="Attendance">
        <Animated.View entering={calm(new ZoomIn())} className="items-center gap-4 py-6">
          <View className="h-28 w-28 items-center justify-center rounded-chip bg-success-soft">
            <Icon name={done.action === 'in' ? 'login-variant' : 'logout-variant'} size={56} color={color.success} />
          </View>
          <AppText variant="headline" weight="bold" className="text-center">
            {done.action === 'in' ? `Welcome, ${done.name.split(' ')[0]}!` : `See you, ${done.name.split(' ')[0]}!`}
          </AppText>
          <AppText tone="muted">
            {done.action === 'in' ? 'Checked in' : 'Checked out'} · {new Date(done.at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
          </AppText>
        </Animated.View>
        <BigButton icon="home-outline" label="Done" onPress={() => router.back()} />
      </Screen>
    );
  return (
    <Screen title={want === 'out' ? 'Check out' : 'Check in'} footer={<BigButton icon={want === 'out' ? 'logout-variant' : 'login-variant'} label={want === 'out' ? 'Check out' : 'Check in'} onPress={() => go()} loading={busy} disabled={code.length !== 6} disabledReason="Type all 6 digits, or scan" />}>
      {!my && loading ? <Skeleton shape={['line']} /> : null}
      {my && !my.staff ? (
        <Card quiet>
          <AppText weight="bold">Your login is not linked to a staff name yet</AppText>
          <AppText variant="caption" tone="muted">Ask your manager to open Staff, tap your name and choose your login.</AppText>
        </Card>
      ) : null}
      {my?.next === 'done' ? (
        <Card quiet>
          <AppText weight="bold">You checked out today</AppText>
          <AppText variant="caption" tone="muted">In {hhmm(my.today?.checkInAt)}, out {hhmm(my.today?.checkOutAt)}. Back for another shift? Check in again below.</AppText>
        </Card>
      ) : null}
      <View className="flex-row gap-2">
        <IconTile icon="qrcode-scan" label="Scan the entrance phone" onPress={() => setScan(true)} testID="scan-kiosk" />
        <IconTile icon="card-account-details-outline" label="My QR code" onPress={() => void showCard()} testID="my-qr" />
      </View>
      <AppText tone="muted">Or type the 6 digits on the entrance phone.</AppText>
      <Animated.View style={wobble}>
      <TextField label="Code" value={code} onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" maxLength={6} placeholder="000000" style={{ fontSize: 34, letterSpacing: 10, fontFamily: 'NotoSans-Bold', textAlign: 'center' }} error={fields.code} />
      </Animated.View>
      <Sheet visible={scan} onClose={() => setScan(false)} title="Scan the entrance phone">{scan ? <Scanner onCode={scanned} /> : null}</Sheet>
      <Sheet visible={!!card} onClose={() => setCard(null)} title={card?.name}>
        {card ? (
          <View className="items-center gap-4 pb-4">
            <QrCode value={card.code} label="My staff QR code" size={260} />
            <AppText tone="muted" className="text-center">Show this to the entrance phone.</AppText>
          </View>
        ) : null}
      </Sheet>
    </Screen>
  );
}
