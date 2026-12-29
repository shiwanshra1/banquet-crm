import { useEffect, useState } from 'react';
import { Modal, View } from 'react-native';
import { useSegments } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { color, useTheme } from '@/theme';
import { isDemo } from '@/lib/demo';
import { useSession } from '@/lib/session';
import { HOMES_FIRST, pageOf, TOURS, type TourStep } from '@/lib/tours';
import { AppText } from './AppText';
import { BigButton } from './BigButton';
import { Icon } from './Icon';
import { calm } from './motion/calm';

const keyFor = (uid: string) => `tours:${uid}`;
const seen = async (uid: string): Promise<string[]> => JSON.parse((await AsyncStorage.getItem(keyFor(uid)).catch(() => null)) ?? '[]') as string[];
/** Pages seen before anyone has a hotel, or has even signed in. Their cards cannot wait for those. */
const EARLY = ['/sign-in', '/consent', '/onboarding', '/join'];
/** Show every first-time card again (from the menu). */
export const replayTours = (uid: string) => (isDemo ? AsyncStorage.setItem(keyFor(uid), '[]') : AsyncStorage.removeItem(keyFor(uid)));
/** The demo is for looking around, so its cards show only after someone asks for them in the menu. */
const quiet = async (uid: string) => isDemo && (await AsyncStorage.getItem(keyFor(uid)).catch(() => null)) === null;

/**
 * First-time cards: the first time a person opens any page, one to four small cards explain it, each
 * pointing at the part it talks about. Shown once per person; "Skip" ends that page's cards.
 * Look adapted from Uiverse.io by LeryLey (MIT License, Copyright (c) LeryLey (Ley Lery)),
 * redrawn for React Native: https://uiverse.io/LeryLey/silent-horse-11
 */
export function TourHost() {
  useTheme();
  const page = pageOf(useSegments());
  const insets = useSafeAreaInsets();
  const { me, org, can } = useSession();
  const path = page === '/' && org?.venueType === 'airbnb' ? 'homes:/' : page;
  const uid = me?.user.uid ?? (path === '/sign-in' ? 'phone' : undefined);
  const [run, setRun] = useState<{ path: string; steps: TourStep[]; i: number } | null>(null);
  useEffect(() => {
    setRun(null);
    const steps = (path === 'homes:/' ? HOMES_FIRST : TOURS[path])?.filter((s) => !s.need || can(s.need));
    if (!uid || !steps?.length || (!EARLY.includes(path) && !path.startsWith('/admin') && (!org || !me?.user.consent))) return;
    let live = true;
    // Let the page arrive first; a card over a moving page is hard to follow.
    const t = setTimeout(() => {
      void Promise.all([seen(uid), quiet(uid)]).then(([done, off]) => live && !off && !done.includes(path) && setRun({ path, steps, i: 0 }));
    }, 900);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [path, uid, org?.id]);
  if (!run) return null;
  const s = run.steps[run.i]!;
  const last = run.i === run.steps.length - 1;
  const end = () => {
    if (uid) void seen(uid).then((d) => AsyncStorage.setItem(keyFor(uid), JSON.stringify([...new Set([...d, run.path])])));
    setRun(null);
  };
  const top = s.at === 'top-left' || s.at === 'top-right';
  const arrow = <View style={{ width: 20, height: 20, transform: [{ rotate: '45deg' }], marginBottom: top ? -10 : 0, marginTop: top ? 0 : -10, marginHorizontal: 24, alignSelf: s.at === 'top-left' ? 'flex-start' : s.at === 'top-right' ? 'flex-end' : 'center' }} className="bg-surface" />;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={end} statusBarTranslucent navigationBarTranslucent>
      <View className="flex-1 px-4" style={{ backgroundColor: 'rgba(5,27,54,0.55)', justifyContent: top ? 'flex-start' : s.at === 'bottom' ? 'flex-end' : 'center', paddingTop: insets.top + 64, paddingBottom: insets.bottom + 112 }}>
        <Animated.View key={run.i} entering={calm(new FadeInDown())} style={{ width: '100%', maxWidth: 420, alignSelf: 'center' }} accessibilityViewIsModal>
          {top ? arrow : null}
          <View className="gap-4 rounded-card bg-surface p-4">
            <View className="flex-row items-center gap-4">
              <View className="h-14 w-14 items-center justify-center rounded-chip bg-primary-soft">
                <Icon name={s.icon} size={30} color={color.primary} />
              </View>
              <AppText variant="title" weight="bold" className="flex-1">{s.title}</AppText>
            </View>
            <AppText>{s.body}</AppText>
            <View className="flex-row items-center gap-2">
              <View className="flex-1 flex-row gap-1" accessible accessibilityLabel={`${run.i + 1} / ${run.steps.length}`}>
                {run.steps.length > 1 ? run.steps.map((_, i) => <View key={i} className={`h-2 rounded-chip ${i === run.i ? 'w-6 bg-primary-fill' : 'w-2 bg-border'}`} />) : null}
              </View>
              {!last ? <BigButton compact variant="soft" label="Skip" onPress={end} testID="tour-skip" /> : null}
              <BigButton compact label={last ? 'Got it' : 'Next'} onPress={() => (last ? end() : setRun({ ...run, i: run.i + 1 }))} testID="tour-next" />
            </View>
          </View>
          {s.at === 'bottom' ? arrow : null}
        </Animated.View>
      </View>
    </Modal>
  );
}
