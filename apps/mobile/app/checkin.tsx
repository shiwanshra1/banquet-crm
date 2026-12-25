import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { AppText, BigButton, Card, Icon, Screen, TextField, useShake } from '@/components';
import { color, useTheme } from '@/theme';
import { api } from '@/lib/api';
import { hhmm } from '@/lib/labels3';
import { invalidate, useApi } from '@/lib/store';
import type { MyDay } from '@/lib/types';
import { useSubmit } from '@/lib/useSubmit';

/** Staff type the 6-digit code shown on the manager's phone. First time today = check in, next = check out. */
export default function CheckIn() {
  useTheme();
  const { data: my } = useApi<MyDay>('/v1/hr/me');
  const want = my?.next === 'out' ? 'out' : 'in';
  const { style: wobble, shake } = useShake();
  const [code, setCode] = useState('');
  const { run, busy, fields } = useSubmit();
  const [done, setDone] = useState<{ action: 'in' | 'out'; at: string; name: string } | null>(null);
  const go = async () => {
    const r = await run(() => api.post<{ action: 'in' | 'out'; at: string; name: string }>('/v1/hr/checkin', { code, want: my?.next === 'done' ? undefined : my?.next }));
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
        <Animated.View entering={ZoomIn.springify().damping(14)} className="items-center gap-4 py-6">
          <View className="h-28 w-28 items-center justify-center rounded-chip bg-success-soft">
            <Icon name={done.action === 'in' ? 'login-variant' : 'logout-variant'} size={56} color={color.success} />
          </View>
          <AppText variant="headline" weight="bold" className="text-center">
            {done.action === 'in' ? `Welcome, ${done.name.split(' ')[0]}!` : `See you, ${done.name.split(' ')[0]}!`}
          </AppText>
          <AppText tone="muted">
            Checked {done.action} at {new Date(done.at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
          </AppText>
        </Animated.View>
        <BigButton icon="home-outline" label="Done" onPress={() => router.back()} />
      </Screen>
    );
  return (
    <Screen title={want === 'out' ? 'Check out' : 'Check in'} footer={<BigButton icon={want === 'out' ? 'logout-variant' : 'login-variant'} label={want === 'out' ? 'Check out' : 'Check in'} onPress={go} loading={busy} disabled={code.length !== 6} disabledReason="Type all 6 digits" />}>
      {my && !my.staff ? (
        <Card quiet>
          <AppText weight="bold">Your login is not linked to a staff name yet</AppText>
          <AppText variant="caption" tone="muted">Ask your manager to open Staff, tap your name and choose your login.</AppText>
        </Card>
      ) : null}
      {my?.next === 'done' ? (
        <Card quiet>
          <AppText weight="bold">You are done for today</AppText>
          <AppText variant="caption" tone="muted">In {hhmm(my.today?.checkInAt)}, out {hhmm(my.today?.checkOutAt)}. If that is wrong, ask your manager to correct it.</AppText>
        </Card>
      ) : null}
      <Card quiet>
        <AppText tone="muted">Ask your manager to open “Attendance code” on their phone, and type the 6 digits you see.</AppText>
      </Card>
      <Animated.View style={wobble}>
      <TextField label="Code" value={code} onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" autoFocus maxLength={6} placeholder="000000" style={{ fontSize: 34, letterSpacing: 10, fontFamily: 'NotoSans-Bold', textAlign: 'center' }} error={fields.code} />
      </Animated.View>
    </Screen>
  );
}
