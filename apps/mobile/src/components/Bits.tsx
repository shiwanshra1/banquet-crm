import type { ReactNode } from 'react';
import { View } from 'react-native';
import { color, elevation, useTheme } from '@/theme';
import type { ApiFail } from '@/lib/api';
import { AppText } from './AppText';
import { BigButton } from './BigButton';
import { Icon, type IconName } from './Icon';
import { BounceSwitch } from './motion/BounceSwitch';
import { PressScale } from './motion/PressScale';
import { RollingNumber } from './motion/RollingNumber';
import { tap } from './tap';

/** `01  Upcoming events            Explore →` */
export function SectionHeader({ n, title, action, onAction }: { n?: number; title: string; action?: string; onAction?: () => void }) {
  return (
    <View className="flex-row items-center gap-2">
      {n !== undefined ? (
        <AppText variant="label" weight="medium" tone="primary" style={{ letterSpacing: 1 }}>
          {String(n).padStart(2, '0')}
        </AppText>
      ) : null}
      <AppText variant="bodyLg" weight="bold" className="flex-1">
        {title}
      </AppText>
      {action ? (
        <PressScale onPress={onAction} accessibilityRole="link" className="justify-center px-1" style={{ minHeight: 44 }}>
          <AppText variant="label" weight="bold" tone="primary">
            {action}
          </AppText>
        </PressScale>
      ) : null}
    </View>
  );
}

/** Label, big rolling number, small delta line with an arrow + words (never colour alone). */
export function StatTile({ label, value, sub, icon, tone = 'blue', onPress }: { label: string; value: string; sub?: string; icon: IconName; tone?: 'blue' | 'green' | 'peach' | 'danger'; onPress?: () => void }) {
  useTheme();
  const tint = { blue: [color.primarySoft, color.primary], green: [color.successSoft, color.success], peach: [color.warningSoft, color.warning], danger: [color.dangerSoft, color.danger] }[tone];
  return (
    <PressScale onPress={onPress} disabled={!onPress} tick accessibilityRole={onPress ? 'button' : undefined} className="flex-1 gap-2 rounded-card border border-border bg-surface p-4" style={elevation.card}>
      <View className="h-10 w-10 items-center justify-center rounded-tile" style={{ backgroundColor: tint[0] }}>
        <Icon name={icon} size={22} color={tint[1]!} />
      </View>
      <AppText variant="caption" tone="muted" numberOfLines={1}>
        {label}
      </AppText>
      <RollingNumber value={value} variant="headline" weight="bold" lineHeight={34} />
      {sub ? (
        <AppText variant="caption" tone="muted" numberOfLines={2}>
          {sub}
        </AppText>
      ) : null}
    </PressScale>
  );
}

/** 56 dp pale tile + line icon + word, for grids. */
export function IconTile({ icon, label, onPress, badge, testID }: { icon: IconName; label: string; onPress?: () => void; badge?: string; testID?: string }) {
  useTheme();
  return (
    <PressScale testID={testID} onPress={onPress} tick accessibilityRole="button" accessibilityLabel={label} className="flex-1 items-center gap-2 rounded-card border border-border bg-surface px-1 py-4" style={elevation.card}>
      <View className="h-14 w-14 items-center justify-center rounded-tile bg-primary-soft">
        <Icon name={icon} size={28} color={color.primary} />
      </View>
      <AppText variant="label" weight="medium" className="w-full text-center" numberOfLines={label.includes(' ') ? 2 : 1} adjustsFontSizeToFit minimumFontScale={0.75}>
        {label}
      </AppText>
      {badge ? (
        <View className="absolute right-2 top-2 rounded-chip bg-danger-fill px-2">
          <AppText variant="tag" weight="bold" tone="inverse">
            {badge}
          </AppText>
        </View>
      ) : null}
    </PressScale>
  );
}

/** Row in a list card: icon tile, title + subtitle, right side, chevron when tappable. */
export function ListRow({ icon, iconBg, iconColor, title, subtitle, right, onPress, testID }: { icon?: IconName; iconBg?: string; iconColor?: string; title: string; subtitle?: string; right?: ReactNode; onPress?: () => void; testID?: string }) {
  useTheme();
  return (
    <PressScale testID={testID} onPress={onPress} disabled={!onPress} scale={0.98} accessibilityRole={onPress ? 'button' : undefined} className="flex-row items-center gap-2 py-2" style={{ minHeight: 56 }}>
      {icon ? (
        <View className="h-11 w-11 items-center justify-center rounded-tile" style={{ backgroundColor: iconBg ?? color.primarySoft }}>
          <Icon name={icon} size={22} color={iconColor ?? color.primary} />
        </View>
      ) : null}
      <View className="flex-1">
        <AppText weight="medium" numberOfLines={1}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="caption" tone="muted" numberOfLines={2}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {right}
      {onPress ? <Icon name="chevron-right" size={22} color={color.inkSubtle} /> : null}
    </PressScale>
  );
}

export const Divider = () => <View className="h-px bg-border" />;

export function SwitchRow({ title, subtitle, value, onChange, disabled }: { title: string; subtitle?: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <PressScale onPress={() => !disabled && onChange(!value)} scale={0.98} tick accessibilityRole="switch" accessibilityState={{ checked: value, disabled }} accessibilityLabel={title} className="flex-row items-center gap-2 py-2" style={tap}>
      <View className="flex-1">
        <AppText weight="medium">{title}</AppText>
        {subtitle ? (
          <AppText variant="caption" tone="muted">
            {subtitle}
          </AppText>
        ) : null}
      </View>
      <BounceSwitch value={value} disabled={disabled} />
    </PressScale>
  );
}

export function EmptyState({ icon, title, body, action, onAction }: { icon: IconName; title: string; body?: string; action?: string; onAction?: () => void }) {
  useTheme();
  return (
    <View className="items-center gap-2 rounded-card border border-dashed border-border bg-surface px-6 py-6">
      <View className="h-20 w-20 items-center justify-center rounded-chip bg-primary-soft">
        <Icon name={icon} size={40} color={color.primaryFill} />
      </View>
      <AppText variant="title" weight="bold" className="text-center">
        {title}
      </AppText>
      {body ? (
        <AppText tone="muted" className="text-center">
          {body}
        </AppText>
      ) : null}
      {action ? <BigButton label={action} icon="plus" onPress={onAction} compact /> : null}
    </View>
  );
}

/** Shown above data when a refresh failed (old data stays visible). */
export function ErrorBanner({ error, onRetry }: { error: ApiFail | null; onRetry?: () => void }) {
  useTheme();
  if (!error) return null;
  const offline = error.code === 'offline';
  return (
    <View className={`flex-row items-center gap-2 rounded-tile px-4 py-2 ${offline ? 'bg-warning-soft' : 'bg-danger-soft'}`}>
      <Icon name={offline ? 'wifi-off' : 'alert-circle-outline'} size={22} color={offline ? color.warning : color.danger} />
      <AppText variant="caption" className="flex-1" tone={offline ? 'warning' : 'danger'}>
        {offline ? 'You are offline. Showing saved data.' : error.message}
      </AppText>
      {onRetry ? (
        <PressScale onPress={onRetry} accessibilityRole="button" className="justify-center px-2" style={{ minHeight: 44 }}>
          <AppText variant="label" weight="bold" tone="primary">
            Retry
          </AppText>
        </PressScale>
      ) : null}
    </View>
  );
}

/** Horizontal bar for simple charts (movers, diet split). */
export function Bar({ label, value, max, right, tint = color.primaryFill }: { label: string; value: number; max: number; right: string; tint?: string }) {
  useTheme();
  const pct = max > 0 ? Math.max(2, Math.min(100, (value / max) * 100)) : 0;
  return (
    <View className="gap-1">
      <View className="flex-row items-center">
        <AppText variant="label" weight="medium" className="flex-1" numberOfLines={1}>
          {label}
        </AppText>
        <AppText variant="caption" tone="muted" tabular>
          {right}
        </AppText>
      </View>
      <View className="h-3 overflow-hidden rounded-chip bg-primary-soft">
        <View style={{ width: `${pct}%`, backgroundColor: tint }} className="h-3 rounded-chip" />
      </View>
    </View>
  );
}

export function KeyValue({ k, v, bold, tone }: { k: string; v: string; bold?: boolean; tone?: 'success' | 'danger' | 'muted' }) {
  return (
    <View className="flex-row items-center py-1">
      <AppText tone="muted" className="flex-1">
        {k}
      </AppText>
      <AppText weight={bold ? 'bold' : 'medium'} tone={tone ?? 'ink'} tabular>
        {v}
      </AppText>
    </View>
  );
}
