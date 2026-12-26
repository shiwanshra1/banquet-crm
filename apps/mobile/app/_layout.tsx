import '../global.css';
import { useEffect } from 'react';
import { Stack, router, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from 'expo-font';
import { NotoSans_400Regular, NotoSans_500Medium, NotoSans_700Bold } from '@expo-google-fonts/noto-sans';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { I18nProvider } from '@/i18n/context';
import { AuthProvider, useAuth } from '@/lib/auth';
import { SessionProvider, useSession } from '@/lib/session';
import { ConfirmHost, ToastProvider, TourHost } from '@/components';
import { pageOf } from '@/lib/tours';
import { color, ThemeProvider, useTheme } from '@/theme';

void SplashScreen.preventAutoHideAsync();

/** Sends people where they belong: sign-in → consent → property setup → the app. */
function Gate() {
  const { status } = useAuth();
  const { me, ready } = useSession();
  const seg = useSegments();
  useEffect(() => {
    if (status === 'loading' || !ready) return;
    const first = seg[0] ?? '';
    const want =
      status === 'signedOut' ? 'sign-in'
      : !me ? null // server unreachable: stay put, screens show the error
      : !me.user.consent ? 'consent'
      : me.orgs.length === 0 ? 'onboarding'
      : null;
    if (want && first !== want && !(want === 'onboarding' && (first === 'join' || (first === 'admin' && me?.admin)))) router.replace(`/${want}`);
    else if (!want && me && ['sign-in', 'consent', 'onboarding', 'join'].includes(first) && me.orgs.length > 0 && me.user.consent) router.replace('/');
    void SplashScreen.hideAsync();
  }, [status, ready, me, seg]);
  return null;
}

/** These pages have a pale top instead of the navy header, so the clock and battery must be dark in light mode. */
const PALE_TOP = ['/leads', '/calendar', '/stock'];
function TopBar() {
  const { scheme } = useTheme();
  return <StatusBar style={scheme !== 'dark' && PALE_TOP.includes(pageOf(useSegments())) ? 'dark' : 'light'} />;
}

/** Apple-style push: the new screen slides over, the old one parallaxes behind. */
function Pages() {
  useTheme();
  return (
    <Stack screenOptions={{ headerShown: false, animation: 'ios_from_right', gestureEnabled: true, contentStyle: { backgroundColor: color.background } }}>
      <Stack.Screen name="menu" options={{ animation: 'slide_from_left' }} />
      <Stack.Screen name="search" options={{ animation: 'fade' }} />
    </Stack>
  );
}

export default function RootLayout() {
  const [loaded, error] = useFonts({ NotoSans: NotoSans_400Regular, 'NotoSans-Medium': NotoSans_500Medium, 'NotoSans-Bold': NotoSans_700Bold });
  if (!loaded && !error) return null;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider>
        <I18nProvider>
          <AuthProvider>
            <SessionProvider>
              <ToastProvider>
                <TopBar />
                <Gate />
                <Pages />
                <TourHost />
                <ConfirmHost />
              </ToastProvider>
            </SessionProvider>
          </AuthProvider>
        </I18nProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
