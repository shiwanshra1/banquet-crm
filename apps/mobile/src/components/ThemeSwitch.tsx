import { useEffect } from 'react';
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import { springs, useTheme } from '@/theme';
import { PressScale } from './motion/PressScale';

const W = 84;
const H = 40;
const K = 32;

/**
 * Day and night switch: the sun rolls across a light blue sky and becomes the moon over navy.
 * Look adapted from Uiverse.io by RiccardoRapelli (MIT License, Copyright (c) RiccardoRapelli),
 * redrawn for React Native: https://uiverse.io/RiccardoRapelli/jolly-chicken-91
 */
export function ThemeSwitch() {
  const { scheme, setPref } = useTheme();
  const dark = scheme === 'dark';
  const v = useSharedValue(dark ? 1 : 0);
  useEffect(() => {
    v.value = withSpring(dark ? 1 : 0, springs.bounce);
  }, [dark, v]);
  const track = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(v.value, [0, 1], ['#9CCBF5', '#06366D']) }));
  const knob = useAnimatedStyle(() => ({ transform: [{ translateX: 4 + v.value * (W - K - 8) }], backgroundColor: interpolateColor(v.value, [0, 1], ['#FFD43B', '#E6E9EF']) }));
  const clouds = useAnimatedStyle(() => ({ opacity: 1 - v.value, transform: [{ translateY: v.value * 20 }] }));
  const stars = useAnimatedStyle(() => ({ opacity: v.value, transform: [{ translateY: (v.value - 1) * 20 }] }));
  const craters = useAnimatedStyle(() => ({ opacity: v.value }));
  return (
    <PressScale tick onPress={() => setPref(dark ? 'light' : 'dark')} accessibilityRole="switch" accessibilityLabel="Dark mode" accessibilityState={{ checked: dark }} hitSlop={8} testID="theme-switch">
      <Animated.View style={[{ width: W, height: H, borderRadius: H / 2, overflow: 'hidden', justifyContent: 'center' }, track]}>
        <Animated.View style={[{ position: 'absolute', right: 4, bottom: 2 }, clouds]}>
          <Svg width={40} height={24} viewBox="0 0 40 24"><Circle cx={12} cy={17} r={7} fill="#fff" /><Circle cx={22} cy={13} r={9} fill="#fff" /><Circle cx={32} cy={17} r={7} fill="#fff" /></Svg>
        </Animated.View>
        <Animated.View style={[{ position: 'absolute', left: 8, top: 6 }, stars]}>
          <Svg width={36} height={28} viewBox="0 0 36 28">
            {[[7, 7, 1], [24, 5, 0.7], [15, 18, 0.8], [30, 20, 1]].map(([x, y, s], i) => <Path key={i} transform={`translate(${x},${y}) scale(${s})`} d="M0-5Q0.8-0.8 5 0Q0.8 0.8 0 5Q-0.8 0.8-5 0Q-0.8-0.8 0-5z" fill="#fff" />)}
          </Svg>
        </Animated.View>
        <Animated.View style={[{ width: K, height: K, borderRadius: K / 2, elevation: 2 }, knob]}>
          <Animated.View style={craters}>
            <Svg width={K} height={K} viewBox="0 0 32 32"><Circle cx={11} cy={11} r={4} fill="#B9C1CE" /><Circle cx={21} cy={19} r={5} fill="#B9C1CE" /><Circle cx={12} cy={23} r={2.5} fill="#B9C1CE" /></Svg>
          </Animated.View>
        </Animated.View>
      </Animated.View>
    </PressScale>
  );
}
