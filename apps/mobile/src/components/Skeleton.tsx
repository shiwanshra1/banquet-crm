import { useEffect, type ReactNode } from 'react';
import { View, type DimensionValue } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import type { ApiFail } from '@/lib/api';
import { AppText } from './AppText';
import { BigButton } from './BigButton';
import { useReduceMotion } from './useReduceMotion';

/** One grey shape that breathes gently (still when the phone asks for less motion). */
export function Bone({ w = '100%', h, r = 8 }: { w?: DimensionValue; h: number; r?: number }) {
  const reduce = useReduceMotion();
  const o = useSharedValue(1);
  useEffect(() => {
    o.value = reduce ? 1 : withRepeat(withTiming(0.45, { duration: 750 }), -1, true);
  }, [reduce, o]);
  const style = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={[{ width: w, height: h, borderRadius: r }, style]} className="bg-surface-muted" />;
}

export type Shape =
  | 'heading' | 'line' | 'segments' | 'search' | 'field' | 'fields' | 'form' | 'chips' | 'button' | 'buttons' | 'tags'
  | 'stats' | 'tiles3' | 'tiles4' | 'counts' | 'tables' | 'places' | 'nights' | 'calendar'
  | 'list' | 'rows' | 'checks' | 'people' | 'cards' | 'leads' | 'counters' | 'kv' | 'text' | 'total' | 'detail' | 'timeline'
  | 'money' | 'feed' | 'slips' | 'tickets' | 'chart' | 'bars' | 'donut' | 'ring' | 'qr' | 'slide' | 'slims';

const times = (n: number) => Array.from({ length: n }, (_, i) => i);
const Box = ({ children }: { children: ReactNode }) => <View className="gap-2 rounded-card border border-border bg-surface p-4">{children}</View>;
const Row = ({ last, icon }: { last?: boolean; icon?: boolean }) => (
  <View className={`flex-row items-center gap-2 py-2 ${last ? '' : 'border-b border-border'}`} style={{ minHeight: 56 }}>
    {icon ? <Bone w={44} h={44} r={16} /> : null}
    <View className="flex-1 gap-2">
      <Bone w="62%" h={16} />
      <Bone w="40%" h={12} />
    </View>
    <Bone w={56} h={20} r={10} />
  </View>
);
const Pair = ({ children }: { children: ReactNode }) => <View className="flex-row items-center justify-between py-1">{children}</View>;
const Field = () => <View className="flex-1 gap-2"><Bone w="34%" h={12} /><Bone h={56} r={16} /></View>;
const Tiles = ({ n }: { n: number }) => <View className="flex-row gap-2">{times(n).map((i) => <View key={i} className="flex-1 items-center gap-2 rounded-card border border-border bg-surface px-2 py-4"><Bone w={56} h={56} r={16} /><Bone w="70%" h={12} /></View>)}</View>;
/** A card with a small tag, a name, a grey line and a badge: how most things in the app are shown. */
const Tagged = ({ children }: { children?: ReactNode }) => (
  <Box>
    <View className="flex-row items-start gap-2">
      <View className="flex-1 gap-2"><Bone w="34%" h={12} /><Bone w="64%" h={20} /><Bone w="48%" h={12} /></View>
      <Bone w={72} h={26} r={13} />
    </View>
    {children}
  </Box>
);

/** Each shape copies one real part of a page, with the same corners, gaps and heights, so nothing jumps when it arrives. */
function Part({ shape }: { shape: Shape }) {
  switch (shape) {
    case 'heading': return <Bone w="46%" h={22} />;
    case 'line': return <View className="gap-2"><Bone h={14} /><Bone w="60%" h={14} /></View>;
    case 'segments': return <Bone h={52} r={26} />;
    case 'search': return <Bone h={48} r={24} />;
    case 'field': return <View className="flex-row"><Field /></View>;
    case 'fields': return <View className="flex-row gap-2"><Field /><Field /></View>;
    case 'form': return <Box><Bone w="40%" h={18} />{times(3).map((i) => <View key={i} className="flex-row"><Field /></View>)}</Box>;
    case 'chips': return <View className="gap-2"><Bone w="26%" h={12} /><View className="flex-row flex-wrap gap-2">{times(4).map((i) => <Bone key={i} w="23%" h={76} r={16} />)}</View></View>;
    case 'button': return <Bone h={56} r={16} />;
    case 'buttons': return <View className="flex-row gap-2"><View className="flex-1"><Bone h={48} r={16} /></View><View className="flex-1"><Bone h={48} r={16} /></View></View>;
    case 'tags': return <View className="flex-row gap-2"><Bone w={84} h={28} r={14} /><Bone w={104} h={28} r={14} /></View>;
    case 'stats': return <View className="flex-row gap-2">{times(2).map((i) => <View key={i} className="flex-1"><Box><Bone w={40} h={40} r={16} /><Bone w="70%" h={12} /><Bone w="50%" h={28} /><Bone w="60%" h={12} /></Box></View>)}</View>;
    case 'tiles3': return <Tiles n={3} />;
    case 'tiles4': return <Tiles n={4} />;
    case 'counts': return <View className="flex-row gap-2">{times(5).map((i) => <View key={i} className="flex-1"><Bone h={60} r={16} /></View>)}</View>;
    case 'tables': return <View className="flex-row flex-wrap gap-2">{times(9).map((i) => <Bone key={i} w="30.5%" h={104} r={20} />)}</View>;
    case 'places': return <View className="flex-row flex-wrap gap-2">{times(2).map((i) => <View key={i} style={{ width: '47%' }}><Box><Bone w="80%" h={18} /><Bone w="60%" h={12} /></Box></View>)}</View>;
    case 'nights': return <Box><View className="flex-row"><Field /></View>{times(5).map((r) => <View key={r} className="flex-row gap-1"><Bone w={56} h={44} r={8} />{times(5).map((i) => <View key={i} className="flex-1"><Bone h={44} r={8} /></View>)}</View>)}</Box>;
    case 'calendar': return <Box><View className="flex-row justify-between"><Bone w={44} h={44} r={22} /><Bone w="40%" h={24} /><Bone w={44} h={44} r={22} /></View>{times(5).map((r) => <View key={r} className="flex-row gap-1">{times(7).map((i) => <View key={i} className="flex-1"><Bone h={44} r={12} /></View>)}</View>)}</Box>;
    case 'list': return <Box>{times(5).map((i) => <Row key={i} icon last={i === 4} />)}</Box>;
    case 'rows': return <Box>{times(5).map((i) => <Row key={i} last={i === 4} />)}</Box>;
    case 'checks': return <View className="gap-4">{times(4).map((i) => <View key={i} className="flex-row items-center gap-4 rounded-card border border-border bg-surface px-4 py-2" style={{ minHeight: 64 }}><Bone w={30} h={30} r={15} /><View className="flex-1 gap-2"><Bone w="66%" h={16} /><Bone w="42%" h={12} /></View></View>)}</View>;
    case 'people': return <View className="gap-2">{times(6).map((i) => <View key={i} className="flex-row items-center gap-2 rounded-card border border-border bg-surface px-4 py-2" style={{ minHeight: 64 }}><Bone w={12} h={12} r={6} /><View className="flex-1 gap-2"><Bone w="52%" h={16} /><Bone w="36%" h={12} /></View></View>)}</View>;
    case 'cards': return <View className="gap-4">{times(3).map((i) => <Tagged key={i} />)}</View>;
    case 'leads': return <View className="gap-4">{times(3).map((i) => <Tagged key={i}><View className="flex-row gap-2"><View className="flex-1"><Bone h={48} r={24} /></View><View className="flex-1"><Bone h={48} r={24} /></View></View></Tagged>)}</View>;
    case 'tickets': return <View className="gap-4">{times(3).map((i) => <Box key={i}><Bone w="26%" h={12} /><Bone w="34%" h={18} />{times(2).map((k) => <View key={k} className="flex-row items-center gap-4 py-1"><Bone w={32} h={20} /><View className="flex-1"><Bone w="70%" h={16} /></View><Bone w={112} h={48} r={16} /></View>)}</Box>)}</View>;
    case 'feed': return <Box><Bone w="24%" h={12} />{times(8).map((i) => <View key={i} className="flex-row gap-2 py-2"><Bone w={56} h={12} /><Bone w={8} h={8} r={4} /><View className="flex-1 gap-2"><Bone w={i % 2 ? '88%' : '70%'} h={16} /><Bone w="30%" h={12} /></View></View>)}</Box>;
    case 'slips': return <View className="gap-4">{times(3).map((i) => <Tagged key={i}><Bone h={48} r={16} /></Tagged>)}</View>;
    case 'counters': return <View className="gap-4">{times(5).map((i) => <Box key={i}><View className="flex-row items-center gap-2"><View className="flex-1 gap-2"><Bone w="60%" h={16} /><Bone w="44%" h={12} /></View><Bone w={112} h={56} r={16} /></View></Box>)}</View>;
    case 'kv': return <Box><Bone w="40%" h={18} />{[44, 32, 52, 38, 46].map((w, i) => <Pair key={i}><Bone w={`${w}%`} h={14} /><Bone w="22%" h={14} /></Pair>)}</Box>;
    case 'text': return <Box><Bone w="50%" h={18} /><Bone h={14} /><Bone w="80%" h={14} /></Box>;
    case 'total': return <Box><Bone w="38%" h={12} /><Bone w="56%" h={40} /><Bone w="82%" h={12} /></Box>;
    case 'detail': return <Box><View className="flex-row justify-between"><Bone w={96} h={28} r={14} /><Bone w={84} h={28} r={14} /></View>{[30, 40, 26, 36].map((w, i) => <Pair key={i}><Bone w={`${w}%`} h={14} /><Bone w="30%" h={14} /></Pair>)}</Box>;
    case 'timeline': return <View className="flex-row justify-between px-2">{times(4).map((i) => <View key={i} className="items-center gap-2"><Bone w={28} h={28} r={14} /><Bone w={56} h={12} /></View>)}</View>;
    case 'chart': return <Box><Bone w="45%" h={18} /><View className="flex-row items-end gap-2" style={{ height: 130 }}>{[60, 90, 45, 110, 75, 125, 95].map((h, i) => <View key={i} className="flex-1"><Bone h={h} /></View>)}</View></Box>;
    case 'money': return <Box><Bone w="20%" h={12} /><Bone w="36%" h={18} /><Bone w="30%" h={12} /><Bone w="28%" h={30} /><Bone w="80%" h={12} /><View className="flex-row items-end gap-2 pt-2" style={{ height: 150 }}>{[60, 90, 45, 110, 75, 125, 95].map((h, i) => <View key={i} className="flex-1"><Bone h={h} /></View>)}</View></Box>;
    case 'bars': return <Box><Bone w="45%" h={18} />{[88, 64, 46, 30].map((w, i) => <View key={i} className="gap-2 py-1"><Bone w="34%" h={12} /><Bone w={`${w}%`} h={12} r={6} /></View>)}</Box>;
    case 'donut': return <Box><View className="flex-row items-center gap-4"><Bone w={120} h={120} r={60} /><View className="flex-1 gap-4">{[80, 60, 70].map((w, i) => <Bone key={i} w={`${w}%`} h={14} />)}</View></View></Box>;
    case 'ring': return <Box><View className="flex-row items-center gap-4"><Bone w={72} h={72} r={36} /><View className="flex-1 gap-2"><Bone w="60%" h={20} /><Bone w="44%" h={12} /></View></View></Box>;
    case 'qr': return <View className="items-center gap-4 rounded-card bg-surface py-6"><Bone w={220} h={220} r={16} /><Bone w="50%" h={40} /><Bone w="70%" h={12} /></View>;
    case 'slide': return <View className="flex-row items-center gap-4 rounded-card bg-surface p-4" style={{ minHeight: 104 }}><Bone w={56} h={56} r={16} /><View className="flex-1 gap-2"><Bone w="34%" h={12} /><Bone w="62%" h={22} /><Bone w="48%" h={12} /></View></View>;
    case 'slims': return <View className="gap-2">{times(4).map((i) => <View key={i} className="flex-row items-center gap-2 rounded-tile border border-border bg-surface px-4 py-2" style={{ minHeight: 56 }}><Bone w={40} h={40} r={16} /><Bone w="56%" h={16} /></View>)}</View>;
  }
}

/** A page still loading: grey shapes exactly where its cards, icons and words will appear. */
export function Skeleton({ shape = ['list'] }: { shape?: Shape[] }) {
  return (
    <View className="gap-4" accessible accessibilityLabel="Loading" accessibilityState={{ busy: true }} testID="skeleton">
      {shape.map((s, i) => <Part key={i} shape={s} />)}
    </View>
  );
}

/** Nothing to show yet: the page's skeleton while it loads, or what went wrong with a way to retry. Never an endless wait. */
export function Pending({ error, onRetry, shape }: { error?: ApiFail | null; onRetry?: () => void; shape?: Shape[] }) {
  if (!error) return <Skeleton shape={shape} />;
  const offline = error.code === 'offline';
  return (
    <View className="items-center gap-4 rounded-card border border-border bg-surface p-6">
      <AppText variant="title" weight="bold" className="text-center">{offline ? 'No internet' : error.status === 403 ? 'Not part of your work' : 'Could not load this'}</AppText>
      <AppText variant="label" tone="muted" className="text-center">{offline ? 'Nothing is saved on this phone for this page yet. Connect once and it will open offline next time.' : error.message}</AppText>
      {onRetry && error.status !== 403 ? <BigButton label="Try again" icon="refresh" onPress={onRetry} compact /> : null}
    </View>
  );
}
