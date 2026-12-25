import { useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import Svg, { Circle, Defs, G, Line, LinearGradient, Path, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { chartSeries, color, useTheme } from '@/theme';
import { AppText } from './AppText';
import { PressScale } from './motion/PressScale';
import { useReduceMotion } from './useReduceMotion';

/**
 * Charts in the blue family: soft fills, thin lines, rounded bars, no grid noise, numbers in words
 * beside them (never colour alone), and a gentle fade-up when they appear. Drawn with react-native-svg.
 */


const seriesColor = (k: number) => {
  const s = chartSeries();
  return s[k % s.length]!;
};

function useWidth(initial = 320) {
  const [w, setW] = useState(initial);
  return { w, onLayout: (e: LayoutChangeEvent) => setW(Math.max(120, Math.round(e.nativeEvent.layout.width))) };
}

const smooth = (pts: [number, number][]) => {
  if (pts.length < 2) return pts.length ? `M${pts[0]![0]},${pts[0]![1]}` : '';
  let d = `M${pts[0]![0]},${pts[0]![1]}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1]!;
    const [x1, y1] = pts[i]!;
    const cx = (x0 + x1) / 2;
    d += ` C${cx},${y0} ${cx},${y1} ${x1},${y1}`;
  }
  return d;
};

function Appear({ children, delay = 0 }: { children: React.ReactNode; delay?: number }) {
  const reduce = useReduceMotion();
  return <Animated.View entering={reduce ? undefined : FadeInDown.duration(420).delay(delay)}>{children}</Animated.View>;
}

/** Small trend line for stat tiles. */
export function Sparkline({ values, color: tint = color.action, height = 36, width = 96 }: { values: number[]; color?: string; height?: number; width?: number }) {
  useTheme();
  const max = Math.max(1, ...values);
  const min = Math.min(0, ...values);
  const pts = values.map((v, i): [number, number] => [(i / Math.max(1, values.length - 1)) * width, height - 2 - ((v - min) / (max - min || 1)) * (height - 4)]);
  return (
    <Svg width={width} height={height}>
      <Path d={smooth(pts)} stroke={tint} strokeWidth={2} fill="none" strokeLinecap="round" />
    </Svg>
  );
}

/**
 * Area/line chart. Each series is a smooth line with a soft fill. `estimateFrom` greys and dashes the part
 * from that index on and labels it "Estimate" (forecasts). Tap a point to read its value.
 */
export function AreaChart({ labels, series, height = 180, format = String, estimateFrom, band }: {
  labels: string[]; series: { name: string; values: number[]; color?: string }[]; height?: number; format?: (n: number) => string; estimateFrom?: number;
  band?: { low: number[]; high: number[] };
}) {
  useTheme();
  const { w, onLayout } = useWidth();
  const [sel, setSel] = useState<number | null>(null);
  const pad = { l: 4, r: 4, t: 12, b: 22 };
  const all = series.flatMap((s) => s.values).concat(band?.high ?? []);
  const max = Math.max(1, ...all) * 1.1;
  const n = Math.max(1, labels.length - 1);
  const x = (i: number) => pad.l + (i / n) * (w - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - v / max) * (height - pad.t - pad.b);
  const step = Math.ceil(labels.length / 6);
  return (
    <Appear>
      <View onLayout={onLayout}>
        <Svg width={w} height={height}>
          <Defs>
            {series.map((s, k) => (
              <LinearGradient key={k} id={`g${k}`} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={s.color ?? seriesColor(k)} stopOpacity={0.28} />
                <Stop offset="1" stopColor={s.color ?? seriesColor(k)} stopOpacity={0.02} />
              </LinearGradient>
            ))}
          </Defs>
          <Line x1={pad.l} x2={w - pad.r} y1={height - pad.b} y2={height - pad.b} stroke={color.border} strokeWidth={1} />
          {band ? (
            <Path
              d={`${band.high.map((v, i) => `${i ? 'L' : 'M'}${x(i)},${y(v)}`).join(' ')} ${[...band.low].reverse().map((v, j) => `L${x(band.low.length - 1 - j)},${y(v)}`).join(' ')} Z`}
              fill={color.surfaceMuted}
              opacity={0.7}
            />
          ) : null}
          {estimateFrom !== undefined ? (
            <G>
              <Rect x={x(estimateFrom)} y={pad.t} width={w - pad.r - x(estimateFrom)} height={height - pad.t - pad.b} fill={color.surfaceMuted} />
              <SvgText x={x(estimateFrom) + 4} y={pad.t + 10} fontSize={10} fill={color.inkMuted}>Estimate</SvgText>
            </G>
          ) : null}
          {series.map((s, k) => {
            const c = s.color ?? seriesColor(k);
            const pts = s.values.map((v, i): [number, number] => [x(i), y(v)]);
            const solid = estimateFrom === undefined ? pts : pts.slice(0, estimateFrom + 1);
            const dashed = estimateFrom === undefined ? [] : pts.slice(estimateFrom);
            return (
              <G key={s.name}>
                {k === 0 && pts.length > 1 ? <Path d={`${smooth(pts)} L${x(pts.length - 1)},${height - pad.b} L${x(0)},${height - pad.b} Z`} fill={`url(#g${k})`} /> : null}
                <Path d={smooth(solid)} stroke={c} strokeWidth={2.5} fill="none" strokeLinecap="round" />
                {dashed.length > 1 ? <Path d={smooth(dashed)} stroke={c} strokeWidth={2} strokeDasharray="5 5" fill="none" /> : null}
              </G>
            );
          })}
          {sel !== null ? (
            <G>
              <Line x1={x(sel)} x2={x(sel)} y1={pad.t} y2={height - pad.b} stroke={color.inkSubtle} strokeDasharray="3 3" />
              {series.map((s, k) => (s.values[sel] !== undefined ? <Circle key={k} cx={x(sel)} cy={y(s.values[sel]!)} r={4.5} fill={color.surface} stroke={s.color ?? seriesColor(k)} strokeWidth={2.5} /> : null))}
            </G>
          ) : null}
          {labels.map((l, i) => (i % step === 0 || i === labels.length - 1 ? <SvgText key={i} x={x(i)} y={height - 6} fontSize={10} fill={color.inkMuted} textAnchor={i === 0 ? 'start' : i === labels.length - 1 ? 'end' : 'middle'}>{l}</SvgText> : null))}
        </Svg>
        <View className="absolute inset-0 flex-row" style={{ bottom: pad.b }}>
          {labels.map((l, i) => (
            <PressScale key={i} scale={1} onPress={() => setSel(sel === i ? null : i)} accessibilityRole="button" accessibilityLabel={`${l}: ${series.map((s) => `${s.name} ${format(s.values[i] ?? 0)}`).join(', ')}`} style={{ flex: 1 }}>
              <View />
            </PressScale>
          ))}
        </View>
        {sel !== null ? (
          <Animated.View entering={FadeIn.duration(150)} className="mt-1 flex-row flex-wrap gap-x-4 rounded-tile bg-primary-soft px-4 py-2">
            <AppText variant="caption" weight="bold">{labels[sel]}</AppText>
            {series.map((s, k) => (
              <AppText key={s.name} variant="caption" style={{ color: s.color ?? seriesColor(k) }} weight="medium">
                {s.name}: {format(s.values[sel] ?? 0)}
              </AppText>
            ))}
          </Animated.View>
        ) : null}
      </View>
    </Appear>
  );
}

/** Rounded vertical bars, optionally stacked (e.g. rooms / restaurant / banquet per day). */
export function BarChart({ labels, stacks, height = 170, format = String, highlightLast = true }: {
  labels: string[]; stacks: { name: string; values: number[]; color?: string }[]; height?: number; format?: (n: number) => string; highlightLast?: boolean;
}) {
  useTheme();
  const { w, onLayout } = useWidth();
  const [sel, setSel] = useState<number | null>(null);
  const pad = { t: 8, b: 20 };
  const totals = labels.map((_, i) => stacks.reduce((s, st) => s + (st.values[i] ?? 0), 0));
  const max = Math.max(1, ...totals);
  const slot = w / Math.max(1, labels.length);
  const bw = Math.max(4, Math.min(22, slot * 0.6));
  const h = height - pad.t - pad.b;
  const step = Math.ceil(labels.length / 7);
  return (
    <Appear>
      <View onLayout={onLayout}>
        <Svg width={w} height={height}>
          {labels.map((l, i) => {
            let acc = 0;
            const cx = slot * i + slot / 2;
            const dim = sel !== null ? sel !== i : highlightLast && i !== labels.length - 1;
            return (
              <G key={i} opacity={dim ? 0.55 : 1}>
                {stacks.map((st, k) => {
                  const v = st.values[i] ?? 0;
                  const bh = (v / max) * h;
                  acc += bh;
                  return v > 0 ? <Rect key={k} x={cx - bw / 2} y={pad.t + h - acc} width={bw} height={Math.max(1.5, bh)} rx={Math.min(6, bw / 2)} fill={st.color ?? seriesColor(k)} /> : null;
                })}
                {i % step === 0 || i === labels.length - 1 ? <SvgText x={cx} y={height - 5} fontSize={10} fill={color.inkMuted} textAnchor="middle">{l}</SvgText> : null}
              </G>
            );
          })}
        </Svg>
        <View className="absolute inset-0 flex-row" style={{ bottom: pad.b }}>
          {labels.map((l, i) => (
            <PressScale key={i} scale={1} onPress={() => setSel(sel === i ? null : i)} accessibilityRole="button" accessibilityLabel={`${l}: ${format(totals[i] ?? 0)}`} style={{ flex: 1 }}>
              <View />
            </PressScale>
          ))}
        </View>
        {sel !== null ? (
          <Animated.View entering={FadeIn.duration(150)} className="mt-1 flex-row flex-wrap gap-x-4 rounded-tile bg-primary-soft px-4 py-2">
            <AppText variant="caption" weight="bold">{labels[sel]} · {format(totals[sel] ?? 0)}</AppText>
            {stacks.length > 1 ? stacks.map((st, k) => <AppText key={st.name} variant="caption" style={{ color: st.color ?? seriesColor(k) }}>{st.name} {format(st.values[sel] ?? 0)}</AppText>) : null}
          </Animated.View>
        ) : null}
      </View>
    </Appear>
  );
}

/** Donut with a big number in the middle and a legend with values (words + numbers, not colour alone). */
export function Donut({ parts, size = 132, center, sub, format = String }: { parts: { label: string; value: number; color?: string }[]; size?: number; center: string; sub?: string; format?: (n: number) => string }) {
  useTheme();
  const total = parts.reduce((s, p) => s + p.value, 0);
  const r = size / 2 - 10;
  const c = 2 * Math.PI * r;
  let off = 0;
  return (
    <Appear>
      <View className="flex-row items-center gap-4">
        <View style={{ width: size, height: size }}>
          <Svg width={size} height={size} style={{ transform: [{ rotate: '-90deg' }] }}>
            <Circle cx={size / 2} cy={size / 2} r={r} stroke={color.primarySoft} strokeWidth={16} fill="none" />
            {total > 0
              ? parts.map((p, k) => {
                  const len = (p.value / total) * c;
                  const el = <Circle key={k} cx={size / 2} cy={size / 2} r={r} stroke={p.color ?? seriesColor(k)} strokeWidth={16} fill="none" strokeDasharray={`${Math.max(0, len - 2)} ${c}`} strokeDashoffset={-off} strokeLinecap="round" />;
                  off += len;
                  return el;
                })
              : null}
          </Svg>
          <View className="absolute inset-0 items-center justify-center">
            <AppText variant="title" weight="bold">{center}</AppText>
            {sub ? <AppText variant="tag" tone="muted">{sub}</AppText> : null}
          </View>
        </View>
        <View className="flex-1 gap-2">
          {parts.map((p, k) => (
            <View key={p.label} className="flex-row items-center gap-2">
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: p.color ?? seriesColor(k) }} />
              <AppText variant="caption" className="flex-1" numberOfLines={1}>{p.label}</AppText>
              <AppText variant="caption" weight="bold" tabular>{format(p.value)}</AppText>
            </View>
          ))}
        </View>
      </View>
    </Appear>
  );
}

/** Progress ring for "x% of target". */
export function Ring({ pct, size = 64, color: tint = color.action, label }: { pct: number; size?: number; color?: string; label?: string }) {
  useTheme();
  const r = size / 2 - 6;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(100, pct));
  return (
    <View style={{ width: size, height: size }} accessible accessibilityLabel={`${Math.round(pct)}%${label ? ` ${label}` : ''}`}>
      <Svg width={size} height={size} style={{ transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={color.primarySoft} strokeWidth={8} fill="none" />
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={tint} strokeWidth={8} fill="none" strokeDasharray={`${(p / 100) * c} ${c}`} strokeLinecap="round" />
      </Svg>
      <View className="absolute inset-0 items-center justify-center">
        <AppText variant="label" weight="bold">{Math.round(pct)}%</AppText>
      </View>
    </View>
  );
}

/** Weekday × hour heat map (busy hours). Darker = more. */
export function Heatmap({ grid, fromHour = 7, toHour = 23 }: { grid: number[][]; fromHour?: number; toHour?: number }) {
  useTheme();
  const { w, onLayout } = useWidth();
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const hours = Array.from({ length: toHour - fromHour + 1 }, (_, i) => fromHour + i);
  const max = Math.max(1, ...grid.flatMap((r) => r.slice(fromHour, toHour + 1)));
  const lw = 30;
  const cw = (w - lw) / hours.length;
  const ch = 18;
  return (
    <Appear>
      <View onLayout={onLayout}>
        <Svg width={w} height={days.length * (ch + 3) + 16}>
          {days.map((d, r) => (
            <G key={d}>
              <SvgText x={0} y={r * (ch + 3) + 13} fontSize={10} fill={color.inkMuted}>{d}</SvgText>
              {hours.map((h, i) => {
                const v = grid[r]?.[h] ?? 0;
                return <Rect key={h} x={lw + i * cw + 1} y={r * (ch + 3)} width={Math.max(2, cw - 2)} height={ch} rx={4} fill={v ? color.action : color.primarySoft} opacity={v ? 0.18 + 0.82 * (v / max) : 1} />;
              })}
            </G>
          ))}
          {hours.filter((h) => h % 3 === 0).map((h) => (
            <SvgText key={h} x={lw + (h - fromHour) * cw + cw / 2} y={days.length * (ch + 3) + 12} fontSize={9} fill={color.inkMuted} textAnchor="middle">{h > 12 ? `${h - 12}p` : h === 12 ? '12p' : `${h}a`}</SvgText>
          ))}
        </Svg>
      </View>
    </Appear>
  );
}

/** Coloured legend row. */
export function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <View className="flex-row flex-wrap gap-x-4 gap-y-1">
      {items.map((i) => (
        <View key={i.label} className="flex-row items-center gap-2">
          <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: i.color }} />
          <AppText variant="caption" tone="muted">{i.label}</AppText>
        </View>
      ))}
    </View>
  );
}
