import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { color, feel } from '@/theme';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';
import { PressScale } from './motion/PressScale';
import { tap } from './tap';

export interface BottomBarItem {
  key: string;
  icon: IconName;
  label: string;
  selected?: boolean;
  onPress?: () => void;
}

function Tab({ item }: { item: BottomBarItem }) {
  return (
    <PressScale scale={feel.tabSquish} tick testID={`tab-${item.key}`} onPress={item.onPress} accessibilityRole="tab" accessibilityLabel={item.label} accessibilityState={{ selected: !!item.selected }} style={tap} className="flex-1 items-center justify-center gap-0.5 py-1">
      <Icon name={item.icon} size={26} color={item.selected ? color.primary : color.inkMuted} />
      <AppText variant="tag" weight={item.selected ? 'bold' : 'medium'} tone={item.selected ? 'primary' : 'muted'} numberOfLines={1}>
        {item.label}
      </AppText>
      <View className={item.selected ? 'h-1 w-6 rounded-chip bg-primary' : 'h-1 w-6'} />
    </PressScale>
  );
}

/** Tabs (icon + word, selected = colour + bold + pill) around a raised 64 dp centre button (UX 1.1 §3.3). */
export function BottomBar({ items, centre }: { items: BottomBarItem[]; centre: { icon: IconName; label: string; onPress?: () => void } }) {
  const insets = useSafeAreaInsets();
  const half = Math.ceil(items.length / 2);
  return (
    <View testID="bottom-bar" accessibilityRole="tablist" className="flex-row items-end border-t border-border bg-surface px-1" style={{ paddingBottom: Math.max(insets.bottom, 6), elevation: 8 }}>
      {items.slice(0, half).map((i) => <Tab key={i.key} item={i} />)}
      <PressScale scale={feel.tabSquish} tick testID="tab-centre" onPress={centre.onPress} accessibilityRole="button" accessibilityLabel={centre.label} className="flex-1 items-center" style={[tap, { marginTop: -28 }]}>
        <View className="items-center justify-center rounded-chip border-4 border-background bg-primary" style={{ width: 64, height: 64, elevation: 6 }}>
          <Icon name={centre.icon} size={32} color={color.onPrimary} />
        </View>
        <AppText variant="tag" weight="bold" tone="primary" numberOfLines={1} className="mt-0.5">
          {centre.label}
        </AppText>
      </PressScale>
      {items.slice(half).map((i) => <Tab key={i.key} item={i} />)}
    </View>
  );
}
