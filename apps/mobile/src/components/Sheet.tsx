import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import Animated, { SlideInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from './AppText';

/** Bottom sheet: dims the screen, slides up with a spring; tap outside or Android back closes it. */
export function Sheet({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title?: string; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Pressable accessibilityLabel="Close" onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(15,23,42,0.35)' }} />
      <Animated.View entering={SlideInDown.springify().damping(20)} className="absolute bottom-0 left-0 right-0 rounded-t-xl bg-surface" style={{ maxHeight: '88%', paddingBottom: insets.bottom + 12 }}>
        <View className="items-center pt-3">
          <View className="h-1.5 w-12 rounded-chip bg-border" />
        </View>
        {title ? (
          <AppText variant="title" weight="bold" className="px-5 pb-2 pt-3">
            {title}
          </AppText>
        ) : null}
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 8, gap: 12 }}>
          {children}
        </ScrollView>
      </Animated.View>
    </Modal>
  );
}
