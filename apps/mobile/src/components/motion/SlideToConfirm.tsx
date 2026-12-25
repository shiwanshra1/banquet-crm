import { useRef, useState } from 'react';
import { View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { interpolate, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { color, springs, tapTarget, useTheme } from '@/theme';
import { haptic } from '@/lib/haptics';
import { AppText } from '../AppText';
import { Icon } from '../Icon';
import { SuccessCheck } from './SuccessCheck';

const PAD = 4;
const THUMB = tapTarget - PAD * 2;

/**
 * Slide to confirm (send a request). Dragging the thumb to the end confirms; letting go early springs
 * it back. Screen readers get a plain button.
 */
export function SlideToConfirm({ label, onConfirm, done, testID }: { label: string; onConfirm: () => unknown; done?: boolean; testID?: string }) {
  useTheme();
  const [width, setWidth] = useState(0);
  const x = useSharedValue(0);
  const max = Math.max(0, width - THUMB - PAD * 2);
  const doneRef = useRef(done);
  doneRef.current = done;
  // If the action fails or is refused (e.g. a form error), the thumb springs back so the person can retry.
  const confirm = () => {
    haptic('success');
    void Promise.resolve()
      .then(onConfirm)
      .catch(() => undefined)
      .then(() => setTimeout(() => !doneRef.current && (x.value = withSpring(0, springs.sheet)), 80));
  };
  const pan = Gesture.Pan()
    .enabled(!done)
    .onUpdate((e) => {
      x.value = Math.min(max, Math.max(0, e.translationX));
    })
    .onEnd(() => {
      if (x.value > max * 0.85) {
        x.value = withSpring(max, springs.sheet);
        scheduleOnRN(confirm);
      } else x.value = withSpring(0, springs.sheet);
    });
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const hint = useAnimatedStyle(() => ({ opacity: interpolate(x.value, [0, max * 0.6 || 1], [1, 0]) }));
  const trail = useAnimatedStyle(() => ({ width: x.value + THUMB + PAD }));
  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="button"
      accessibilityLabel={label}
      onAccessibilityTap={confirm}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={{ height: tapTarget, padding: PAD }}
      className="justify-center overflow-hidden rounded-chip bg-primary-soft"
    >
      <Animated.View style={[{ position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 999, backgroundColor: color.primary, opacity: 0.18 }, trail]} />
      <Animated.View style={hint} className="absolute inset-0 items-center justify-center">
        <AppText weight="bold" tone="primary">
          {label}
        </AppText>
      </Animated.View>
      <GestureDetector gesture={pan}>
        <Animated.View style={[{ width: THUMB, height: THUMB }, thumb]} className="items-center justify-center rounded-chip bg-primary-fill">
          {done ? <SuccessCheck size={28} /> : <Icon name="chevron-double-right" size={28} color={color.onPrimary} />}
        </Animated.View>
      </GestureDetector>
    </View>
  );
}
