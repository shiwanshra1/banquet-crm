import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { elevation } from '@/theme';
import { AppText } from './AppText';
import { PressScale } from './motion/PressScale';

/** White card, 20 dp radius, thin pale border, soft airy shadow (UX 1.1 §3.1). Tappable when `onPress` is set. */
export function Card({ title, tag, right, children, onPress, green, className = '', style, testID }: { title?: string; tag?: string; right?: ReactNode; children?: ReactNode; onPress?: () => void; green?: boolean; className?: string; style?: StyleProp<ViewStyle>; testID?: string }) {
  const body = (
    <>
      {tag ? (
        <AppText variant="tag" weight="medium" tone="muted" caps className="mb-1">
          {tag}
        </AppText>
      ) : null}
      {title || right ? (
        <View className="mb-2 flex-row items-center gap-2">
          {title ? (
            <AppText variant="title" weight="bold" className="flex-1">
              {title}
            </AppText>
          ) : (
            <View className="flex-1" />
          )}
          {right}
        </View>
      ) : null}
      {children}
    </>
  );
  const cls = `rounded-card border bg-surface p-4 ${green ? 'border-border-green' : 'border-border'} ${className}`;
  if (onPress)
    return (
      <PressScale testID={testID} onPress={onPress} tick accessibilityRole="button" className={cls} style={[elevation.card, style]}>
        {body}
      </PressScale>
    );
  return (
    <View testID={testID} className={cls} style={[elevation.card, style]}>
      {body}
    </View>
  );
}
