import { useState } from 'react';
import { View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { AppText, BigButton, Card, DemoPicker, Icon, Sheet, TextField, useToast } from '@/components';
import { color, useTheme } from '@/theme';
import { useT } from '@/i18n/context';
import { isDemo } from '@/lib/demo';
import { demoAllowed, hasFirebase, SignInError, useAuth } from '@/lib/auth';

/** Flat pastel illustration: a banquet hall with a canopy, string lights and a table (no photos, UX 1.1 §3.4). */
function HallArt() {
  useTheme();
  return (
    <Svg width={260} height={170} viewBox="0 0 260 170" accessibilityElementsHidden>
      <Rect x="0" y="0" width="260" height="170" rx="28" fill={color.primarySoft} />
      <Circle cx="210" cy="40" r="18" fill={color.warningSoft} />
      <Path d="M40 80 Q130 20 220 80 Z" fill={color.warningSoft} />
      <Rect x="48" y="80" width="164" height="70" rx="10" fill={color.onPrimary} />
      <Rect x="112" y="104" width="36" height="46" rx="6" fill={color.successSoft} />
      {[60, 80, 100, 120, 140, 160, 180, 200].map((x, i) => (
        <Circle key={x} cx={x} cy={78 + (i % 2) * 4} r="3.5" fill={i % 2 ? color.warningFill : color.action} />
      ))}
      <Rect x="64" y="100" width="30" height="20" rx="5" fill={color.surfaceMuted} />
      <Rect x="166" y="100" width="30" height="20" rx="5" fill={color.surfaceMuted} />
      <Rect x="20" y="150" width="220" height="8" rx="4" fill={color.successFill} opacity="0.35" />
    </Svg>
  );
}

export default function SignIn() {
  const { scheme } = useTheme();
  const { t, lang, setLang } = useT();
  const { signInGoogle, signInDemo } = useAuth();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  const [demo, setDemo] = useState(false);
  const [name, setName] = useState('');
  const google = async () => {
    setBusy(true);
    try {
      await signInGoogle();
    } catch (e) {
      toast({ message: e instanceof SignInError ? e.message : 'Could not sign in.', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  if (isDemo) return <><StatusBar style={scheme === 'dark' ? 'light' : 'dark'} /><DemoPicker /></>;
  return (
    <View className="flex-1 bg-background px-4" style={{ paddingTop: insets.top + 12, paddingBottom: insets.bottom + 16 }}>
      {/* The only screen without the navy header, so the clock and battery need dark icons in light mode. */}
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <View className="flex-row justify-end">
        <BigButton compact variant="soft" icon="translate" label={lang === 'en' ? 'हिंदी' : 'English'} onPress={() => setLang(lang === 'en' ? 'hi' : 'en')} />
      </View>
      <View className="flex-1 items-center justify-center gap-6">
        <HallArt />
        <View className="items-center gap-2">
          <View className="flex-row items-center gap-2">
            <Icon name="silverware-variant" size={28} color={color.primary} />
            <AppText variant="headline" weight="bold">
              {t('app.name')}
            </AppText>
          </View>
          <AppText variant="title" weight="bold" className="text-center">
            {t('auth.title')}
          </AppText>
          <AppText tone="muted" className="text-center">
            {t('auth.subtitle')}
          </AppText>
        </View>
      </View>
      <View className="gap-2">
        <BigButton icon="google" label={t('auth.google')} onPress={google} loading={busy} disabled={!hasFirebase} disabledReason="Google sign-in turns on once Firebase is connected (see README). Use the demo for now." testID="google" />
        {demoAllowed ? <BigButton variant="secondary" icon="play-circle-outline" label="Try the demo" onPress={() => setDemo(true)} testID="demo" /> : null}
        <AppText variant="caption" tone="muted" className="text-center">
          Next you will see exactly what data we keep and why.
        </AppText>
      </View>
      <Sheet visible={demo} onClose={() => setDemo(false)} title="Try the demo">
        <Card quiet>
          <AppText tone="muted">Demo sign-in works without Google, for testing. Your data is real on the server you point the app at.</AppText>
        </Card>
        <TextField label="Your name" value={name} onChangeText={setName} placeholder="e.g. Rakesh Gupta" autoFocus />
        <BigButton icon="arrow-right" label="Continue" onPress={() => void signInDemo(name || 'Owner')} />
      </Sheet>
    </View>
  );
}
