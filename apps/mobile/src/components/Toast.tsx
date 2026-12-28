import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { SlideInDown, SlideOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { color, feel, useTheme } from '@/theme';
import { haptic } from '@/lib/haptics';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';
import { calm } from './motion/calm';
import { PressScale } from './motion/PressScale';
import { SuccessCheck } from './motion/SuccessCheck';

interface ToastInput {
  message: string;
  icon?: IconName;
  tone?: 'ok' | 'error';
  /** "Undo" on the right; the message then stays a little longer. */
  undo?: () => void;
}
type Shown = ToastInput & { id: number };
const ShowCtx = createContext<(t: ToastInput) => void>(() => undefined);
const HostCtx = createContext<{ toast: Shown | null; hide: () => void }>({ toast: null, hide: () => undefined });
/** `const toast = useToast(); toast({ message: 'Saved' })` */
export const useToast = () => useContext(ShowCtx);

/** Draws the current message. Sheets are separate windows on Android, so each has its own host. */
export function ToastHost({ sheet }: { sheet?: boolean }) {
  useTheme();
  const { toast, hide } = useContext(HostCtx);
  const insets = useSafeAreaInsets();
  if (!toast) return null;
  const bad = toast.tone === 'error';
  return (
    <Animated.View key={toast.id} entering={calm(new SlideInDown())} exiting={SlideOutDown.duration(180)} pointerEvents="box-none" style={[{ position: 'absolute', left: 16, right: 16 }, sheet ? { top: insets.top + 16 } : { bottom: insets.bottom + 96 }]}>
      <View accessibilityLiveRegion="polite" accessibilityRole="alert" className="flex-row items-center gap-2 rounded-tile px-4 py-2" style={{ minHeight: 56, elevation: 8, backgroundColor: bad ? color.dangerFill : color.toast }}>
        {bad || toast.icon ? <Icon name={toast.icon ?? 'alert-circle-outline'} size={24} color={color.onPrimary} /> : <SuccessCheck size={24} />}
        <AppText variant="label" tone="inverse" className="flex-1">
          {toast.message}
        </AppText>
        {toast.undo ? (
          <PressScale
            tick
            onPress={() => {
              toast.undo?.();
              hide();
            }}
            accessibilityRole="button"
            className="items-center justify-center px-2"
            style={{ minHeight: 48 }}
          >
            <AppText variant="label" weight="bold" tone="inverse" style={{ textDecorationLine: 'underline' }}>
              Undo
            </AppText>
          </PressScale>
        ) : null}
      </View>
    </Animated.View>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Shown | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const id = useRef(0);
  const hide = useCallback(() => setToast(null), []);
  const show = useCallback((t: ToastInput) => {
    if (timer.current) clearTimeout(timer.current);
    haptic(t.tone === 'error' ? 'warning' : 'success');
    setToast({ ...t, id: ++id.current });
    // Long messages (what to fix) stay long enough to read.
    timer.current = setTimeout(() => setToast(null), Math.max(t.undo ? 6000 : feel.toastMs, t.message.length * 60));
  }, []);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const host = useMemo(() => ({ toast, hide }), [toast, hide]);
  return (
    <ShowCtx.Provider value={show}>
      <HostCtx.Provider value={host}>
        {children}
        <ToastHost />
      </HostCtx.Provider>
    </ShowCtx.Provider>
  );
}
