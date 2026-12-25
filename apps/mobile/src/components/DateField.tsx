import { useState } from 'react';
import { View } from 'react-native';
import { todayIST, type IsoDate } from '@atithi/shared';
import { color, useTheme } from '@/theme';
import { dateLabel } from '@/lib/format';
import { AppText } from './AppText';
import { Icon } from './Icon';
import { MonthGrid } from './MonthGrid';
import { PressScale } from './motion/PressScale';
import { Sheet } from './Sheet';

/** Date input that opens a month-grid sheet (no extra native date-picker module). */
export function DateField({ label, value, onChange, error, allowPast }: { label: string; value?: IsoDate; onChange: (d: IsoDate) => void; error?: string; allowPast?: boolean }) {
  useTheme();
  const [open, setOpen] = useState(false);
  const base = value ?? todayIST();
  const [ym, setYm] = useState<[number, number]>([Number(base.slice(0, 4)), Number(base.slice(5, 7))]);
  return (
    <View className="gap-1">
      <AppText variant="label" weight="medium" tone="muted">
        {label}
      </AppText>
      <PressScale onPress={() => setOpen(true)} tick accessibilityRole="button" accessibilityLabel={`${label}: ${value ?? 'not set'}`} className={`min-h-tap flex-row items-center gap-2 rounded-button border-2 bg-surface px-4 ${error ? 'border-danger' : 'border-border'}`}>
        <Icon name="calendar-month-outline" size={20} color={color.inkMuted} />
        <AppText className="flex-1" tone={value ? 'ink' : 'subtle'}>
          {value ? dateLabel(value, true) : 'Pick a date'}
        </AppText>
        <Icon name="chevron-down" size={20} color={color.inkSubtle} />
      </PressScale>
      {error ? (
        <AppText variant="caption" tone="danger">
          {error}
        </AppText>
      ) : null}
      <Sheet visible={open} onClose={() => setOpen(false)} title={label}>
        <MonthGrid
          year={ym[0]}
          month={ym[1]}
          selected={value}
          minDate={allowPast ? undefined : todayIST()}
          onMonth={(y, m) => setYm([y, m])}
          onSelect={(d) => {
            onChange(d);
            setOpen(false);
          }}
        />
      </Sheet>
    </View>
  );
}
