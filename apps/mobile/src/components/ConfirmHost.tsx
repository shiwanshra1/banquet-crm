import { useEffect, useRef, useState } from 'react';
import { Modal, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { color, useTheme } from '@/theme';
import { setAskFirst } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { AppText } from './AppText';
import { BigButton } from './BigButton';
import { Icon } from './Icon';
import { calm } from './motion/calm';

/** The words on the "go on" button, for warnings where "Continue" would be vague. */
const GO: Record<string, string> = {
  room_dirty: 'Check in anyway', overstay: 'Leave out extra nights', balance_due: 'Check out unpaid', refund_due: 'Check out anyway',
  has_advance: 'Cancel and keep it', over_capacity: 'Book anyway', past_date: 'Add old event', duplicate_lead: 'Add anyway', over_due: 'Save anyway',
};

/**
 * "Warn, never block": when the server finds something odd, this asks once in plain words. The safe choice
 * is first and Android's back button means "go back". One host for the whole app; it opens above sheets.
 */
export function ConfirmHost() {
  useTheme();
  const [ask, setAsk] = useState<{ message: string; code: string } | null>(null);
  const answer = useRef<((v: boolean) => void) | null>(null);
  useEffect(() => {
    setAskFirst(
      (message, code) =>
        new Promise<boolean>((resolve) => {
          answer.current?.(false);
          answer.current = resolve;
          haptic('warning');
          setAsk({ message, code });
        }),
    );
    return () => setAskFirst(async () => false);
  }, []);
  const done = (v: boolean) => {
    setAsk(null);
    answer.current?.(v);
    answer.current = null;
  };
  return (
    <Modal visible={!!ask} transparent animationType="fade" onRequestClose={() => done(false)} statusBarTranslucent navigationBarTranslucent>
      <View className="flex-1 items-center justify-center px-6" style={{ backgroundColor: 'rgba(5,27,54,0.55)' }}>
        <Animated.View entering={calm(new ZoomIn())} accessibilityViewIsModal className="w-full gap-4 rounded-card bg-surface p-6" style={{ maxWidth: 420 }}>
          <View className="h-14 w-14 items-center justify-center self-center rounded-chip bg-warning-soft">
            <Icon name="alert-outline" size={30} color={color.warning} />
          </View>
          <AppText variant="bodyLg" weight="medium" className="text-center">{ask?.message}</AppText>
          <View className="gap-2">
            <BigButton label="Go back" onPress={() => done(false)} testID="confirm-back" />
            <BigButton variant="secondary" label={GO[ask?.code ?? ''] ?? 'Continue'} onPress={() => done(true)} testID="confirm-go" />
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}
