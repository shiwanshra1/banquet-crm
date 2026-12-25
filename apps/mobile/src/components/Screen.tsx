import type { ReactNode } from 'react';
import { KeyboardAvoidingView, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { color, useTheme } from '@/theme';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';
import { PressScale } from './motion/PressScale';
import { PullScroll } from './PullScroll';
import { tap } from './tap';

/** Round icon button for the navy header. `dot` marks something new (and says so to screen readers). */
export function HeaderIcon({ icon, label, onPress, dot, testID }: { icon: IconName; label: string; onPress?: () => void; dot?: boolean; testID?: string }) {
  useTheme();
  return (
    <PressScale testID={testID} onPress={onPress} tick accessibilityRole="button" accessibilityLabel={dot ? `${label}, something new` : label} style={tap} className="items-center justify-center rounded-chip">
      <Icon name={icon} size={26} color={color.onHeader} />
      {dot ? <View className="absolute rounded-chip border-2 border-header bg-danger-mark" style={{ width: 14, height: 14, top: 12, right: 12 }} /> : null}
    </PressScale>
  );
}

/**
 * A stack screen: back button + title (+ actions), scrolling body with pull-to-refresh, keyboard-safe,
 * and an optional sticky footer (for the main action) that stays above the keyboard.
 */
export function Screen({ title, subtitle, back = true, actions, children, footer, onRefresh, refreshing = false, scroll = true, testID }: {
  title?: string; subtitle?: string; back?: boolean; actions?: ReactNode; children: ReactNode; footer?: ReactNode; onRefresh?: () => void; refreshing?: boolean; scroll?: boolean; testID?: string;
}) {
  useTheme();
  const insets = useSafeAreaInsets();
  const header = title ? (
    <View className="flex-row items-center gap-1 bg-header px-1 pb-1" style={{ paddingTop: insets.top + 4 }}>
      {back ? <HeaderIcon icon="arrow-left" label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} testID="back" /> : <View className="w-2" />}
      <View className="flex-1 px-1">
        <AppText variant="title" weight="bold" tone="onHeader" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="caption" tone="onHeaderMuted" numberOfLines={1}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {actions}
    </View>
  ) : (
    <View className="bg-header" style={{ height: insets.top }} />
  );
  const body = scroll ? (
    <PullScroll
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: footer ? 24 : insets.bottom + 24 }}
      onRefresh={onRefresh}
      refreshing={refreshing}
    >
      {children}
    </PullScroll>
  ) : (
    <View className="flex-1">{children}</View>
  );
  return (
    <KeyboardAvoidingView testID={testID} behavior="padding" className="flex-1 bg-background">
      {header}
      {body}
      {footer ? (
        <View className="gap-2 border-t border-border bg-surface px-4 pt-2" style={{ paddingBottom: Math.max(insets.bottom, 16) }}>
          {footer}
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}
