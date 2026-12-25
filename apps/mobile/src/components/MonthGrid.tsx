import { View } from 'react-native';
import { monthDays, todayIST, weekdayMon0, type IsoDate } from '@atithi/shared';
import { color, useTheme } from '@/theme';
import { monthLabel } from '@/lib/format';
import { AppText } from './AppText';
import { Icon } from './Icon';
import { PressScale } from './motion/PressScale';

const WD = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/**
 * Month grid. Each day can show two half-day marks (morning / evening) coloured by booking state,
 * so a hall manager sees free and taken slots at a glance.
 */
export function MonthGrid({ year, month, selected, onSelect, onMonth, marks, minDate }: {
  year: number; month: number; selected?: IsoDate; onSelect: (d: IsoDate) => void; onMonth: (y: number, m: number) => void;
  marks?: Record<IsoDate, [string | undefined, string | undefined]>; minDate?: IsoDate;
}) {
  useTheme();
  const days = monthDays(year, month);
  const lead = weekdayMon0(days[0]!);
  const today = todayIST();
  const cells: Array<IsoDate | null> = [...Array(lead).fill(null), ...days];
  while (cells.length % 7) cells.push(null);
  const shift = (d: number) => {
    const m = month + d;
    onMonth(m < 1 ? year - 1 : m > 12 ? year + 1 : year, m < 1 ? 12 : m > 12 ? 1 : m);
  };
  return (
    <View className="gap-2">
      <View className="flex-row items-center">
        <PressScale onPress={() => shift(-1)} tick accessibilityRole="button" accessibilityLabel="Previous month" className="h-11 w-11 items-center justify-center rounded-chip bg-primary-soft">
          <Icon name="chevron-left" size={24} color={color.primary} />
        </PressScale>
        <AppText variant="title" weight="bold" className="flex-1 text-center">
          {monthLabel(year, month)}
        </AppText>
        <PressScale onPress={() => shift(1)} tick accessibilityRole="button" accessibilityLabel="Next month" className="h-11 w-11 items-center justify-center rounded-chip bg-primary-soft">
          <Icon name="chevron-right" size={24} color={color.primary} />
        </PressScale>
      </View>
      <View className="flex-row">
        {WD.map((w, i) => (
          <AppText key={i} variant="tag" weight="bold" tone="subtle" className="flex-1 text-center">
            {w}
          </AppText>
        ))}
      </View>
      {Array.from({ length: cells.length / 7 }, (_, r) => (
        <View key={r} className="flex-row gap-1">
          {cells.slice(r * 7, r * 7 + 7).map((d, i) => {
            if (!d) return <View key={i} className="flex-1" style={{ height: 50 }} />;
            const on = d === selected;
            const past = !!minDate && d < minDate;
            const mk = marks?.[d];
            return (
              <PressScale
                key={d}
                scale={0.9}
                tick
                disabled={past}
                onPress={() => onSelect(d)}
                accessibilityRole="button"
                accessibilityLabel={d}
                accessibilityState={{ selected: on, disabled: past }}
                className={`flex-1 items-center justify-center rounded-tile ${on ? 'bg-primary-fill' : d === today ? 'border border-primary' : ''}`}
                style={{ height: 50, opacity: past ? 0.35 : 1 }}
              >
                <AppText variant="label" weight={on || d === today ? 'bold' : 'regular'} tone={on ? 'inverse' : 'ink'}>
                  {Number(d.slice(8))}
                </AppText>
                {mk ? (
                  <View className="mt-1 flex-row gap-1">
                    <View className="h-1.5 w-3 rounded-chip" style={{ backgroundColor: mk[0] ?? 'transparent' }} />
                    <View className="h-1.5 w-3 rounded-chip" style={{ backgroundColor: mk[1] ?? 'transparent' }} />
                  </View>
                ) : null}
              </PressScale>
            );
          })}
        </View>
      ))}
    </View>
  );
}
