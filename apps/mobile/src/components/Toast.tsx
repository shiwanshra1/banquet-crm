import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { SlideInDown, SlideOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { color, feel, pastel } from '@/theme';
import { haptic } from '@/lib/haptics';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';

interface ToastInput {
  message: string;
  icon?: IconName;
  tone?: 'ok' | 'error';
}
const Ctx = createContext<(t: ToastInput) => void>(() => undefined);
/** `const toast = useToast(); toast({ message: 'Saved' })` */
export const useToast = () => useContext(Ctx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<(ToastInput & { id: number }) | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const insets = useSafeAreaInsets();
  const show = useCallback((t: ToastInput) => {
    if (timer.current) clearTimeout(timer.current);
    haptic(t.tone === 'error' ? 'warning' : 'success');
    setToast({ ...t, id: Date.now() });
    timer.current = setTimeout(() => setToast(null), feel.toastMs);
  }, []);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  return (
    <Ctx.Provider value={show}>
      {children}
      {toast ? (
        <Animated.View key={toast.id} entering={SlideInDown.springify().damping(18)} exiting={SlideOutDown.duration(180)} pointerEvents="none" style={{ position: 'absolute', left: 16, right: 16, bottom: insets.bottom + 96 }}>
          <View accessibilityLiveRegion="polite" className="flex-row items-center gap-3 rounded-tile px-4 py-3" style={{ minHeight: 56, elevation: 8, backgroundColor: toast.tone === 'error' ? pastel.danger : pastel.night }}>
            <Icon name={toast.icon ?? (toast.tone === 'error' ? 'alert-circle-outline' : 'check-circle-outline')} size={22} color={color.onPrimary} />
            <AppText tone="inverse" className="flex-1">
              {toast.message}
            </AppText>
          </View>
        </Animated.View>
      ) : null}
    </Ctx.Provider>
  );
}
