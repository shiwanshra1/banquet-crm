import { useEffect } from 'react';
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { color, springs, useTheme } from '@/theme';

const W = 52;
const H = 32;
const K = 26;

/** A switch whose thumb slides with a little bounce. Visual only: the row around it is the control. */
export function BounceSwitch({ value, disabled }: { value: boolean; disabled?: boolean }) {
  useTheme();
  const v = useSharedValue(value ? 1 : 0);
  useEffect(() => {
    v.value = withSpring(value ? 1 : 0, springs.bounce);
  }, [value, v]);
  // Read here, not in the worklet: the palette is swapped on the JS side.
  const off = color.borderStrong;
  const on = color.primaryFill;
  const track = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(v.value, [0, 1], [off, on]) }));
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: 3 + v.value * (W - K - 6) }, { scaleX: 1 + Math.abs(0.5 - Math.abs(v.value - 0.5)) * 0.25 }] }));
  return (
    <Animated.View style={[{ width: W, height: H, borderRadius: H / 2, justifyContent: 'center', opacity: disabled ? 0.5 : 1 }, track]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View style={[{ width: K, height: K, borderRadius: K / 2, backgroundColor: color.onPrimary, elevation: 2 }, thumb]} />
    </Animated.View>
  );
}
