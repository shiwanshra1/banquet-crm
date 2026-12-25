import { useEffect } from 'react';
import Animated, { Easing, useAnimatedProps, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import { color, motion, useTheme } from '@/theme';

const ACircle = Animated.createAnimatedComponent(Circle);
const APath = Animated.createAnimatedComponent(Path);

/** Success: first the circle draws, then the tick. */
export function SuccessCheck({ size = 24, tint = color.onPrimary, play = true }: { size?: number; tint?: string; play?: boolean }) {
  useTheme();
  const r = 10;
  const circ = 2 * Math.PI * r;
  const tick = 15;
  const c = useSharedValue(play ? 0 : 1);
  const k = useSharedValue(play ? 0 : 1);
  useEffect(() => {
    if (!play) return;
    const ease = Easing.bezier(0.2, 0.8, 0.2, 1);
    c.value = withTiming(1, { duration: motion.slow, easing: ease });
    k.value = withDelay(motion.slow - 60, withTiming(1, { duration: motion.base, easing: ease }));
  }, [play, c, k]);
  const circleProps = useAnimatedProps(() => ({ strokeDashoffset: circ * (1 - c.value) }));
  const tickProps = useAnimatedProps(() => ({ strokeDashoffset: tick * (1 - k.value) }));
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no">
      <ACircle cx={12} cy={12} r={r} stroke={tint} strokeWidth={2} fill="none" strokeDasharray={circ} animatedProps={circleProps} strokeLinecap="round" rotation={-90} origin="12,12" />
      <APath d="M7.5 12.5l3 3 6-6.5" stroke={tint} strokeWidth={2.2} fill="none" strokeLinecap="round" strokeLinejoin="round" strokeDasharray={tick} animatedProps={tickProps} />
    </Svg>
  );
}
