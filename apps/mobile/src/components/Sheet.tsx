import { useEffect, type ReactNode } from 'react';
import { Keyboard, KeyboardAvoidingView, Modal, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { interpolate, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { feel, springs } from '@/theme';
import { AppText } from './AppText';
import { ToastHost } from './Toast';

/**
 * Bottom sheet: slides up with a spring you can catch mid-way. Swipe its top down, tap outside or press
 * Android back to close. The keyboard pushes it up, and messages show above it. While the keyboard is open,
 * back and a tap outside only hide the keyboard, so nobody loses what they typed.
 */
export function Sheet({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title?: string; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const leave = () => (Keyboard.isVisible() ? Keyboard.dismiss() : onClose());
  const y = useSharedValue(height);
  const h = useSharedValue(1);
  useEffect(() => {
    if (visible) {
      y.value = height;
      y.value = withSpring(0, springs.sheet);
    }
  }, [visible, height, y]);
  const pan = Gesture.Pan()
    .onUpdate((e) => {
      y.value = Math.max(0, e.translationY);
    })
    .onEnd((e) => {
      if (e.translationY > h.value * feel.sheetDismiss || e.velocityY > feel.flickVelocity) {
        y.value = withTiming(h.value + 40, { duration: 160 }, () => scheduleOnRN(onClose));
      } else y.value = withSpring(0, springs.sheet);
    });
  const body = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  const shade = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [0, Math.max(1, h.value)], [0.45, 0], 'clamp') }));
  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={leave} statusBarTranslucent navigationBarTranslucent>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Animated.View className="absolute inset-0 bg-black" style={shade} />
        <KeyboardAvoidingView behavior="padding" style={{ flex: 1, justifyContent: 'flex-end' }}>
          <Pressable accessibilityLabel="Close" accessibilityRole="button" onPress={leave} style={{ flex: 1, minHeight: insets.top + 24 }} />
          <Animated.View onLayout={(e) => (h.value = e.nativeEvent.layout.height)} className="rounded-t-xl bg-surface" style={[{ flexShrink: 1, paddingBottom: insets.bottom + 16 }, body]}>
            <GestureDetector gesture={pan}>
              <View className="px-4 pb-2 pt-2" style={{ minHeight: 40 }}>
                <View className="mb-2 h-1.5 w-12 self-center rounded-chip bg-border" />
                {title ? (
                  <AppText variant="title" weight="bold">
                    {title}
                  </AppText>
                ) : null}
              </View>
            </GestureDetector>
            <ScrollView style={{ flexGrow: 0 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8, gap: 16 }}>
              {children}
            </ScrollView>
          </Animated.View>
        </KeyboardAvoidingView>
        <ToastHost sheet />
      </GestureHandlerRootView>
    </Modal>
  );
}
