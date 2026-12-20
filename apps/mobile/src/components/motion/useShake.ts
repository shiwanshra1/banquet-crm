import { useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import { haptic } from '@/lib/haptics';

/** A short side-to-side shake ("that's not right"), e.g. a wrong code. */
export function useShake() {
  const x = useSharedValue(0);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const shake = () => {
    haptic('warning');
    const d = 45;
    x.value = withSequence(
      withTiming(-10, { duration: d }),
      withTiming(10, { duration: d }),
      withTiming(-7, { duration: d }),
      withTiming(7, { duration: d }),
      withTiming(-3, { duration: d }),
      withTiming(0, { duration: d }),
    );
  };
  return { style, shake };
}
