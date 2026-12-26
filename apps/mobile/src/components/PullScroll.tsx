import { useEffect, type ReactNode } from 'react';
import { ActivityIndicator, View, type ScrollViewProps } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { color, feel, springs, useTheme } from '@/theme';
import { haptic } from '@/lib/haptics';

const TRIGGER = 56;

/**
 * Pull to refresh with real resistance: the finger moves all the way, the list only 35%. Past the trigger
 * it ticks once; letting go refreshes, letting go early springs back. `native` must sit directly on the
 * scroll view: around a plain view it swallows the touch and nothing scrolls.
 */
function usePull(onRefresh?: () => void, refreshing = false) {
  const y = useSharedValue(0);
  const top = useSharedValue(true);
  const armed = useSharedValue(false);
  const start = useSharedValue(0);
  useEffect(() => {
    y.value = withSpring(refreshing ? TRIGGER * 0.8 : 0, springs.sheet);
  }, [refreshing, y]);
  const go = () => onRefresh?.();
  const tick = () => haptic('tick');
  const native = Gesture.Native();
  const pan = Gesture.Pan()
    .enabled(!!onRefresh && !refreshing)
    .simultaneousWithExternalGesture(native)
    .activeOffsetY(8)
    .failOffsetX([-16, 16])
    .onUpdate((e) => {
      if (!top.value) {
        start.value = e.translationY;
        if (y.value > 0) y.value = 0;
        return;
      }
      const d = Math.max(0, (e.translationY - start.value) * feel.pullRatio);
      y.value = Math.min(d, 110);
      const on = d >= TRIGGER;
      if (on !== armed.value) {
        armed.value = on;
        if (on) scheduleOnRN(tick);
      }
    })
    .onFinalize(() => {
      if (armed.value) scheduleOnRN(go);
      else y.value = withSpring(0, springs.sheet);
      armed.value = false;
      start.value = 0;
    });
  const onScroll = useAnimatedScrollHandler((e) => {
    top.value = e.contentOffset.y <= 0;
  });
  return { y, pan, native, scrollProps: { onScroll, scrollEventThrottle: 16, overScrollMode: onRefresh ? ('never' as const) : ('auto' as const) }, refreshing };
}

function Pull({ pull, children }: { pull: ReturnType<typeof usePull>; children: ReactNode }) {
  useTheme();
  const { y, refreshing } = pull;
  const body = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  const spin = useAnimatedStyle(() => ({ opacity: Math.min(1, y.value / TRIGGER), transform: [{ translateY: y.value * 0.5 - 14 }, { rotate: `${y.value * 6}deg` }] }));
  return (
    <View className="flex-1 overflow-hidden">
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, right: 0, alignItems: 'center' }, spin]}>
        <ActivityIndicator animating={refreshing} hidesWhenStopped={false} color={color.action} size={28} />
      </Animated.View>
      <GestureDetector gesture={pull.pan}>
        <Animated.View style={[{ flex: 1 }, body]}>{children}</Animated.View>
      </GestureDetector>
    </View>
  );
}

/** A scroll view with that pull built in. */
export function PullScroll({ onRefresh, refreshing, children, ...rest }: ScrollViewProps & { onRefresh?: () => void; refreshing?: boolean; children: ReactNode }) {
  const pull = usePull(onRefresh, refreshing);
  return (
    <Pull pull={pull}>
      <GestureDetector gesture={pull.native}>
        <Animated.ScrollView {...rest} {...pull.scrollProps}>
          {children}
        </Animated.ScrollView>
      </GestureDetector>
    </Pull>
  );
}
