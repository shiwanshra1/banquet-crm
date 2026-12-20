import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { color } from '@/theme';
import { AppText } from './AppText';
import { Icon } from './Icon';
import { HeaderIcon } from './Screen';

/** Curved top header (UX 1.1 §3.3): menu · greeting + property · actions. Pale blue → mint, curved bottom edge. */
export function CurvedHeader({ greeting, place, onMenu, right, children }: { greeting: string; place?: string; onMenu?: () => void; right?: ReactNode; children?: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View>
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
        <Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 100 100">
          <Defs>
            <LinearGradient id="hdr" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={color.primarySoft} />
              <Stop offset="1" stopColor={color.background} />
            </LinearGradient>
          </Defs>
          <Rect width="100" height="100" fill={color.background} />
          <Path d="M0,0 H100 V86 Q50,104 0,86 Z" fill="url(#hdr)" />
        </Svg>
      </View>
      <View className="flex-row items-center gap-1 px-2" style={{ paddingTop: insets.top + 4 }}>
        {onMenu ? <HeaderIcon icon="menu" label="Menu" onPress={onMenu} testID="menu" /> : null}
        <View className="flex-1 px-1">
          <AppText variant="title" weight="bold" numberOfLines={1}>
            {greeting}
          </AppText>
          {place ? (
            <View className="flex-row items-center gap-1">
              <Icon name="office-building-marker-outline" size={16} color={color.primary} />
              <AppText variant="caption" tone="muted" numberOfLines={1}>
                {place}
              </AppText>
            </View>
          ) : null}
        </View>
        {right}
      </View>
      <View className="px-4 pb-6 pt-3">{children}</View>
    </View>
  );
}
