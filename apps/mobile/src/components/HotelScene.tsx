import { useEffect, type ReactNode } from 'react';
import { useWindowDimensions, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';
import { useAuth } from '@/lib/auth';
import { isDemo } from '@/lib/demo';
import { AppText } from './AppText';
import { HeaderIcon } from './Screen';
import { useReduceMotion } from './useReduceMotion';

/**
 * The app's genre is a living hotel: the building behind Home is the person's own property. The sky, sun
 * and moon follow the real time in India, a window lights up for every occupied share of the rooms, and the
 * lawn's fairy lights come on when there is an event today. Solid colours, no gradients.
 */
export type Phase = 'morning' | 'day' | 'evening' | 'night';
const istHour = () => {
  const d = new Date(Date.now() + 330 * 60_000);
  return d.getUTCHours() + d.getUTCMinutes() / 60;
};
export const phaseAt = (h: number): Phase => (h >= 5 && h < 10 ? 'morning' : h >= 10 && h < 16.5 ? 'day' : h >= 16.5 && h < 19 ? 'evening' : 'night');

/** Every sky is deep enough for white words on top (4.5:1 or more). */
const SKY: Record<Phase, { sky: string; low: string; far: string; wall: string; wing: string; dark: string; lit: string; lawn: string }> = {
  morning: { sky: '#0F69BD', low: '#5BA3E6', far: '#2F7FC9', wall: '#FFFFFF', wing: '#E8F1FA', dark: '#9DBFE2', lit: '#FFD98A', lawn: '#4E9A63' },
  day: { sky: '#0755A6', low: '#3D8ED8', far: '#1D6BB8', wall: '#FFFFFF', wing: '#E8F1FA', dark: '#8DB4DC', lit: '#FFE3A3', lawn: '#4E9A63' },
  evening: { sky: '#1D3F78', low: '#E08B4F', far: '#355B94', wall: '#DDE7F3', wing: '#C9D9EA', dark: '#5E7FA8', lit: '#FFCF70', lawn: '#35704A' },
  night: { sky: '#051B36', low: '#0B2A50', far: '#0C2B52', wall: '#2A4A73', wing: '#223F64', dark: '#132C4C', lit: '#FFD270', lawn: '#173F33' },
};
const STARS: [number, number][] = [[24, 18], [70, 42], [118, 12], [150, 50], [206, 22], [252, 44], [330, 14], [345, 58], [40, 66], [290, 10]];

function Cloud({ top, scale, delay }: { top: number; scale: number; delay: number }) {
  const { width } = useWindowDimensions();
  const reduce = useReduceMotion();
  const x = useSharedValue(delay);
  useEffect(() => {
    x.value = reduce ? delay : withRepeat(withTiming(delay + 0.18, { duration: 24_000, easing: Easing.inOut(Easing.quad) }), -1, true);
  }, [reduce, delay, x]);
  const st = useAnimatedStyle(() => ({ transform: [{ translateX: x.value * width }] }));
  return (
    <Animated.View style={[{ position: 'absolute', top }, st]} pointerEvents="none">
      <Svg width={64 * scale} height={28 * scale} viewBox="0 0 64 28"><Path d="M12 26a10 10 0 0 1 1-20 14 14 0 0 1 26-1 11 11 0 0 1 14 9 7 7 0 0 1-1 12z" fill="#FFFFFF" opacity={0.28} /></Svg>
    </Animated.View>
  );
}

export function HotelScene({ occupancy = 0, event, hour = istHour(), height }: { occupancy?: number; event?: boolean; hour?: number; height: number }) {
  const phase = phaseAt(hour);
  const c = SKY[phase];
  const night = phase === 'night';
  // Sun travels 5:00 → 19:00, moon 19:00 → 5:00, both right-to-left arcs that stay clear of the words.
  const t = night ? ((hour - 19 + 24) % 24) / 10 : (hour - 5) / 14;
  const sx = 40 + t * 280;
  const sy = 92 - Math.sin(Math.PI * Math.min(1, Math.max(0, t))) * 40;
  const cols = 5;
  const rows = 6;
  const lit = Math.round(Math.min(1, Math.max(0, occupancy)) * cols * rows);
  return (
    <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height, backgroundColor: c.sky, overflow: 'hidden' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {!night ? <><Cloud top={height * 0.28} scale={1} delay={0.05} /><Cloud top={height * 0.18} scale={0.7} delay={0.62} /></> : null}
      <Svg width="100%" height={150} viewBox="0 0 360 150" preserveAspectRatio="xMidYMax slice" style={{ position: 'absolute', bottom: 0 }}>
        {night ? STARS.map(([x, y], i) => <Circle key={i} cx={x} cy={y} r={i % 3 ? 0.9 : 1.4} fill="#DCEBFA" />) : null}
        {night ? <G><Circle cx={sx} cy={sy} r={13} fill="#F4EED8" /><Circle cx={sx + 5} cy={sy - 4} r={11} fill={c.sky} /></G> : <Circle cx={sx} cy={sy} r={15} fill={phase === 'evening' ? '#FFB45C' : '#FFD75E'} />}
        <Path d="M0 118 Q60 92 130 112 T260 104 T360 114 V150 H0z" fill={c.far} />
        <Rect x={0} y={132} width={360} height={18} fill={c.lawn} />
        {/* Wing: lobby and cafe */}
        <Rect x={172} y={92} width={92} height={42} fill={c.wing} />
        {[0, 1, 2, 3].map((i) => <Rect key={i} x={180 + i * 20} y={101} width={13} height={11} rx={1.5} fill={night || phase === 'evening' ? c.lit : c.dark} />)}
        <Path d="M176 118 h84 l4 7 h-92z" fill="#0755A6" />
        {[0, 1, 2, 3, 4, 5].map((i) => <Rect key={i} x={174 + i * 15} y={118} width={7} height={7} fill="#FFFFFF" opacity={0.85} />)}
        {/* Tower: one window for each share of rooms, lit when occupied */}
        <Rect x={104} y={44} width={72} height={90} fill={c.wall} />
        <Rect x={100} y={39} width={80} height={6} rx={2} fill="#06366D" />
        <Rect x={138} y={28} width={2} height={12} fill={c.wall} />
        <Path d="M140 28 h13 l-3 4 3 4 h-13z" fill="#1479D4" />
        {Array.from({ length: rows * cols }, (_, i) => {
          // Fill in a scattered order, the way rooms really fill.
          const on = (i * 7) % (rows * cols) < lit;
          return <Rect key={i} x={110 + (i % cols) * 12.6} y={51 + Math.floor(i / cols) * 11.5} width={8} height={7} rx={1.2} fill={on ? c.lit : c.dark} />;
        })}
        <Rect x={133} y={122} width={14} height={12} rx={2} fill="#06366D" />
        {/* Banquet lawn: the tent and fairy lights appear on event days */}
        {event ? (
          <G>
            <Path d="M282 134 v-18 l18-14 18 14 v18z" fill={c.wall} /><Path d="M282 116 l18-14 18 14z" fill="#1479D4" /><Rect x={295} y={120} width={10} height={14} fill={c.lit} />
            <Path d="M264 104 Q273 114 282 106 Q291 98 300 102 Q309 98 318 106 Q328 114 340 104" stroke="#FFFFFF" strokeWidth={0.7} fill="none" opacity={0.7} />
            {[[268, 107], [276, 109], [286, 104], [294, 102], [306, 102], [314, 104], [324, 109], [334, 107]].map(([x, y], i) => <Circle key={i} cx={x} cy={y} r={1.8} fill="#FFD270" />)}
          </G>
        ) : (
          <G><Ellipse cx={300} cy={122} rx={13} ry={12} fill={night ? '#1D5140' : '#3E8A55'} /><Rect x={298.5} y={128} width={3} height={8} fill="#6B4E37" /><Ellipse cx={322} cy={126} rx={9} ry={9} fill={night ? '#1A4838' : '#58A46C'} /></G>
        )}
        <Ellipse cx={66} cy={118} rx={14} ry={16} fill={night ? '#1D5140' : '#3E8A55'} /><Rect x={64.5} y={126} width={3} height={10} fill="#6B4E37" />
        <Ellipse cx={36} cy={125} rx={10} ry={10} fill={night ? '#1A4838' : '#58A46C'} />
      </Svg>
    </View>
  );
}

/** Home's top bar, laid straight on the scene (nothing opaque hides it): menu · greeting · search · bell. */
export function SceneHeader({ greeting, place, onMenu, onSearch, onBell, bell, occupancy, event, children }: {
  greeting: string; place?: string; onMenu: () => void; onSearch: () => void; onBell: () => void; bell?: boolean; occupancy?: number; event?: boolean; children?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { signOut } = useAuth();
  const height = insets.top + 224;
  return (
    <View>
      <HotelScene height={height} occupancy={occupancy} event={event} />
      <View className="flex-row items-center px-1" style={{ paddingTop: insets.top + 4 }}>
        <HeaderIcon icon="menu" label="Menu" onPress={onMenu} testID="menu" />
        <View className="flex-1 px-1">
          <AppText variant="bodyLg" weight="bold" tone="inverse" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{greeting}</AppText>
          {place ? <AppText variant="caption" numberOfLines={1} style={{ color: '#DCEBFA' }}>{place}</AppText> : null}
        </View>
        {isDemo ? <HeaderIcon icon="account-switch-outline" label="Switch job" onPress={() => void signOut()} testID="switch" /> : null}
        <HeaderIcon icon="magnify" label="Search everything" onPress={onSearch} testID="search" />
        <HeaderIcon icon={bell ? 'bell-badge-outline' : 'bell-outline'} label="What needs you" onPress={onBell} dot={bell} testID="bell" />
      </View>
      <View className="px-4" style={{ marginTop: height - insets.top - 60 - 24 }}>{children}</View>
    </View>
  );
}
