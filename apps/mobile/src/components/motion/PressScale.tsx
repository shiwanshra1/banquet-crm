import type { ReactNode } from 'react';
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { feel, springs } from '@/theme';
import { haptic } from '@/lib/haptics';
import { useReduceMotion } from '../useReduceMotion';

const APressable = Animated.createAnimatedComponent(Pressable);

export interface PressScaleProps extends Omit<PressableProps, 'style' | 'children'> {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  className?: string;
  /** How far it sinks (default 0.95). */
  scale?: number;
  /** A haptic tick when pressed. */
  tick?: boolean;
}

/**
 * Every tappable thing: sinks to 95% on press and springs back, so the thumb feels it land. The
 * spring is interruptible: tapping again mid-animation continues from where it is.
 */
export function PressScale({ children, style, className, scale = feel.pressScale, tick, onPressIn, onPressOut, ...rest }: PressScaleProps) {
  const reduce = useReduceMotion();
  const s = useSharedValue(1);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  return (
    <APressable
      {...rest}
      className={className}
      style={[style, anim]}
      onPressIn={(e) => {
        if (!reduce) s.value = withSpring(scale, springs.press);
        if (tick) haptic('tick');
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        s.value = withSpring(1, springs.press);
        onPressOut?.(e);
      }}
    >
      {children}
    </APressable>
  );
}
