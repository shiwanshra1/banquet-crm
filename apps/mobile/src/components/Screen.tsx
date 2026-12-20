import type { ReactNode } from 'react';
import { KeyboardAvoidingView, RefreshControl, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { color } from '@/theme';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';
import { PressScale } from './motion/PressScale';
import { tap } from './tap';

export function HeaderIcon({ icon, label, onPress, testID }: { icon: IconName; label: string; onPress?: () => void; testID?: string }) {
  return (
    <PressScale testID={testID} onPress={onPress} tick accessibilityRole="button" accessibilityLabel={label} style={tap} className="items-center justify-center rounded-chip">
      <Icon name={icon} size={26} color={color.ink} />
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
  const insets = useSafeAreaInsets();
  const header = title ? (
    <View className="flex-row items-center gap-1 px-2 pb-2" style={{ paddingTop: insets.top + 4 }}>
      {back ? <HeaderIcon icon="arrow-left" label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} testID="back" /> : <View className="w-2" />}
      <View className="flex-1 px-1">
        <AppText variant="title" weight="bold" numberOfLines={1}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="caption" tone="muted" numberOfLines={1}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {actions}
    </View>
  ) : (
    <View style={{ height: insets.top }} />
  );
  const body = scroll ? (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: footer ? 24 : insets.bottom + 120 }}
      refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[color.primaryFill]} /> : undefined}
    >
      {children}
    </ScrollView>
  ) : (
    <View className="flex-1">{children}</View>
  );
  return (
    <KeyboardAvoidingView testID={testID} behavior="padding" className="flex-1 bg-background">
      {header}
      {body}
      {footer ? (
        <View className="gap-2 border-t border-border bg-surface px-4 pt-3" style={{ paddingBottom: Math.max(insets.bottom, 12) }}>
          {footer}
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}
