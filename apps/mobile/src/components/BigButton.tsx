import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { color } from '@/theme';
import { haptic } from '@/lib/haptics';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';
import { PressScale } from './motion/PressScale';
import { SuccessCheck } from './motion/SuccessCheck';
import { useShake } from './motion/useShake';
import { tap } from './tap';

type Variant = 'primary' | 'secondary' | 'soft' | 'danger' | 'success';
const BOX: Record<Variant, string> = {
  primary: 'bg-primary',
  secondary: 'border-2 border-primary bg-surface',
  soft: 'bg-primary-soft',
  danger: 'bg-danger',
  success: 'bg-success',
};
const FG: Record<Variant, { tone: 'inverse' | 'primary'; icon: string }> = {
  primary: { tone: 'inverse', icon: color.onPrimary },
  secondary: { tone: 'primary', icon: color.primary },
  soft: { tone: 'primary', icon: color.primary },
  danger: { tone: 'inverse', icon: color.onDanger },
  success: { tone: 'inverse', icon: color.onPrimary },
};

/** Icon + word, ≥ 56 dp; sinks when pressed; spinner while loading, then the success tick. Disabled + reason = shake + explanation. */
export function BigButton({ label, icon, onPress, variant = 'primary', disabled, disabledReason, loading, done, doneLabel, compact, testID }: {
  label: string; icon?: IconName; onPress?: () => void; variant?: Variant; disabled?: boolean; disabledReason?: string; loading?: boolean; done?: boolean; doneLabel?: string; compact?: boolean; testID?: string;
}) {
  const fg = FG[variant];
  const { style: shakeStyle, shake } = useShake();
  const [reason, setReason] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  useEffect(() => {
    if (done) haptic('success');
  }, [done]);
  const explain = !!disabled && !!disabledReason;
  const press = () => {
    if (explain) {
      shake();
      setReason(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setReason(false), 3000);
      return;
    }
    onPress?.();
  };
  return (
    <View className={compact ? '' : 'w-full'}>
      <Animated.View style={shakeStyle}>
        <PressScale
          testID={testID}
          onPress={press}
          disabled={(disabled && !explain) || loading || done}
          accessibilityRole="button"
          accessibilityLabel={done && doneLabel ? doneLabel : label}
          accessibilityState={{ disabled: !!disabled, busy: !!loading }}
          style={[compact ? { minHeight: 44 } : tap, disabled ? { opacity: 0.45 } : null]}
          className={`flex-row items-center justify-center gap-2 rounded-button ${compact ? 'px-4' : 'px-6'} ${BOX[variant]}`}
        >
          {loading ? <ActivityIndicator color={fg.icon} /> : done ? <SuccessCheck size={24} tint={fg.icon} /> : icon ? <Icon name={icon} size={compact ? 20 : 24} color={fg.icon} /> : null}
          <AppText variant={compact ? 'label' : 'bodyLg'} weight="bold" tone={fg.tone}>
            {done && doneLabel ? doneLabel : label}
          </AppText>
        </PressScale>
      </Animated.View>
      {reason && disabledReason ? (
        <Animated.View entering={FadeIn.duration(150)} exiting={FadeOut.duration(150)} className="mt-2 flex-row items-center gap-2 px-1">
          <Icon name="information-outline" size={18} color={color.inkMuted} />
          <AppText variant="caption" tone="muted" className="flex-1">
            {disabledReason}
          </AppText>
        </Animated.View>
      ) : null}
    </View>
  );
}
