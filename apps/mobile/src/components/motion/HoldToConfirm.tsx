import { useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { color, feel, springs, useTheme } from '@/theme';
import { haptic } from '@/lib/haptics';
import { AppText } from '../AppText';
import { Icon, type IconName } from '../Icon';
import { tap } from '../tap';

/**
 * Hold to confirm, for things that cannot be undone (delete data, erase account). The button fills
 * while the finger stays down; letting go early drains it back. Screen readers get a plain button
 * (a double tap confirms), since they cannot hold.
 */
export function HoldToConfirm({ label, holdLabel, icon = 'delete-outline', onConfirm, testID }: { label: string; holdLabel: string; icon?: IconName; onConfirm: () => void; testID?: string }) {
  useTheme();
  const p = useSharedValue(0);
  const s = useSharedValue(1);
  const [width, setWidth] = useState(0);
  const [holding, setHolding] = useState(false);
  const fired = useRef(false);
  const fire = () => {
    if (fired.current) return;
    fired.current = true;
    haptic('success');
    onConfirm();
  };
  const fill = useAnimatedStyle(() => ({ width: p.value * width }));
  const box = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  return (
    <Animated.View style={box}>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={holdLabel}
        onAccessibilityTap={fire}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        onPressIn={() => {
          fired.current = false;
          setHolding(true);
          haptic('tick');
          s.value = withSpring(feel.pressScale + 0.02, springs.press);
          p.value = withTiming(1, { duration: feel.holdMs * (1 - p.value), easing: Easing.linear }, (finished) => {
            if (finished) scheduleOnRN(fire);
          });
        }}
        onPressOut={() => {
          setHolding(false);
          s.value = withSpring(1, springs.press);
          if (p.value < 1) {
            cancelAnimation(p);
            p.value = withTiming(0, { duration: 250 });
          }
        }}
        style={tap}
        className="overflow-hidden rounded-button border-2 border-danger bg-danger-soft"
      >
        <Animated.View style={[{ position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: color.danger }, fill]} />
        <View className="flex-1 flex-row items-center justify-center gap-2 px-6">
          <Icon name={icon} size={24} color={holding ? color.onDanger : color.danger} />
          <AppText variant="bodyLg" weight="bold" tone={holding ? 'inverse' : 'danger'}>
            {holding ? holdLabel : label}
          </AppText>
        </View>
      </Pressable>
    </Animated.View>
  );
}
