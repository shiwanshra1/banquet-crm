import { useEffect } from 'react';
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

export type Shape = 'segments' | 'search' | 'stats' | 'chart' | 'list' | 'tiles' | 'form' | 'calendar' | 'detail' | 'hero' | 'rooms' | 'text' | 'actions';

const Box = ({ children }: { children: React.ReactNode }) => <View className="gap-2 rounded-card border border-border bg-surface p-4">{children}</View>;
const Row = ({ last }: { last?: boolean }) => (
  <View className={`flex-row items-center gap-2 py-2 ${last ? '' : 'border-b border-border'}`} style={{ minHeight: 56 }}>
    <Bone w={44} h={44} r={16} />
    <View className="flex-1 gap-2">
      <Bone w="62%" h={16} />
      <Bone w="40%" h={12} />
    </View>
    <Bone w={56} h={16} />
  </View>
);

function Part({ shape }: { shape: Shape }) {
  switch (shape) {
    case 'segments': return <Bone h={52} r={26} />;
    case 'search': return <Bone h={48} r={24} />;
    case 'actions': return <View className="flex-row gap-2">{[0, 1, 2, 3].map((i) => <View key={i} className="flex-1 items-center gap-2"><Bone w={56} h={56} r={16} /><Bone w={48} h={12} /></View>)}</View>;
    case 'stats': return <View className="flex-row gap-2">{[0, 1].map((i) => <View key={i} className="flex-1"><Box><Bone w={40} h={40} r={16} /><Bone w="70%" h={12} /><Bone w="50%" h={28} /></Box></View>)}</View>;
    case 'chart': return <Box><Bone w="45%" h={18} /><View className="flex-row items-end gap-2" style={{ height: 130 }}>{[60, 90, 45, 110, 75, 125, 95].map((h, i) => <View key={i} className="flex-1"><Bone h={h} /></View>)}</View></Box>;
    case 'list': return <Box>{[0, 1, 2, 3].map((i) => <Row key={i} last={i === 3} />)}</Box>;
    case 'tiles': return <View className="gap-2">{[0, 1].map((r) => <View key={r} className="flex-row gap-2">{[0, 1, 2, 3].map((i) => <View key={i} className="flex-1"><Bone h={80} r={16} /></View>)}</View>)}</View>;
    case 'rooms': return <Box>{[0, 1, 2].map((r) => <View key={r} className="flex-row gap-2">{[0, 1, 2, 3].map((i) => <View key={i} className="flex-1"><Bone h={64} r={16} /></View>)}</View>)}</Box>;
    case 'form': return <Box>{[0, 1, 2].map((i) => <View key={i} className="gap-2"><Bone w="30%" h={12} /><Bone h={56} r={16} /></View>)}</Box>;
    case 'calendar': return <Box><View className="flex-row justify-between"><Bone w={44} h={44} r={22} /><Bone w="40%" h={24} /><Bone w={44} h={44} r={22} /></View>{[0, 1, 2, 3, 4].map((r) => <View key={r} className="flex-row gap-1">{[0, 1, 2, 3, 4, 5, 6].map((i) => <View key={i} className="flex-1"><Bone h={50} r={16} /></View>)}</View>)}</Box>;
    case 'detail': return <Box><View className="flex-row items-center gap-4"><Bone w={56} h={56} r={16} /><View className="flex-1 gap-2"><Bone w="70%" h={20} /><Bone w="45%" h={14} /></View></View><View className="flex-row gap-2"><View className="flex-1"><Bone h={48} r={16} /></View><View className="flex-1"><Bone h={48} r={16} /></View></View></Box>;
    case 'hero': return <Bone h={148} r={20} />;
    case 'text': return <Box><Bone w="50%" h={18} /><Bone h={14} /><Bone w="80%" h={14} /></Box>;
  }
}

/** A page still loading: grey shapes exactly where its icons, cards and words will appear. */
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
