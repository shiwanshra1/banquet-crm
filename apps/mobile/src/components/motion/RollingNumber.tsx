import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSpring } from 'react-native-reanimated';
import { springs } from '@/theme';
import { AppText, type AppTextProps } from '../AppText';
import { useReduceMotion } from '../useReduceMotion';

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

function Digit({ d, h, i, textProps }: { d: number; h: number; i: number; textProps: AppTextProps }) {
  const y = useSharedValue(-d * h);
  useEffect(() => {
    y.value = withDelay(i * 40, withSpring(-d * h, springs.digit));
  }, [d, h, i, y]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return (
    <View style={{ height: h, overflow: 'hidden' }}>
      <Animated.View style={style}>
        {DIGITS.map((n) => (
          <AppText key={n} {...textProps} tabular style={[textProps.style, { height: h, lineHeight: h }]}>
            {n}
          </AppText>
        ))}
      </Animated.View>
    </View>
  );
}

/**
 * A formatted number (₹1,25,000) whose digits roll into place one after another when it changes,
 * so the eye catches the change. Separators and symbols stay still. Screen readers read the text.
 */
export function RollingNumber({ value, lineHeight = 30, testID, ...textProps }: { value: string; lineHeight?: number } & AppTextProps) {
  const reduce = useReduceMotion();
  if (reduce) return <AppText {...textProps} testID={testID} tabular>{value}</AppText>;
  const chars = [...value];
  const digitCount = chars.filter((c) => /\d/.test(c)).length;
  let di = 0;
  return (
    <View testID={testID} accessible accessibilityLabel={value} className="flex-row items-end">
      {chars.map((c, k) => {
        if (/\d/.test(c)) {
          const i = digitCount - 1 - di++;
          return <Digit key={`d${k}-${chars.length}`} d={Number(c)} h={lineHeight} i={i} textProps={textProps} />;
        }
        return (
          <AppText key={`c${k}`} {...textProps} tabular style={[textProps.style, { height: lineHeight, lineHeight }]}>
            {c}
          </AppText>
        );
      })}
    </View>
  );
}
