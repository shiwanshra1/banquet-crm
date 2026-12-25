import { View } from 'react-native';
import { color, useTheme } from '@/theme';
import { AppText } from './AppText';
import { Icon } from './Icon';

/** Where something has got to: steps in a row, done ones ticked, joined by a line (like tracking an order). */
export function Timeline({ steps, stopped }: { steps: { label: string; done: boolean }[]; stopped?: string }) {
  useTheme();
  const at = steps.findIndex((s) => !s.done);
  if (stopped)
    return (
      <View className="flex-row items-center gap-2 rounded-tile bg-danger-soft px-4" style={{ minHeight: 48 }}>
        <Icon name="close-circle-outline" size={22} color={color.danger} />
        <AppText weight="medium" tone="danger">{stopped}</AppText>
      </View>
    );
  return (
    <View className="flex-row px-2" accessible accessibilityLabel={steps.map((s) => `${s.label}: ${s.done ? 'done' : 'not yet'}`).join(', ')}>
      {steps.map((s, i) => (
        <View key={s.label} className="flex-1 items-center gap-1">
          <View className="w-full flex-row items-center">
            <View className={`h-0.5 flex-1 ${i === 0 ? '' : s.done ? 'bg-action' : 'bg-border'}`} />
            <View className={`h-7 w-7 items-center justify-center rounded-chip ${s.done ? 'bg-primary-fill' : i === at ? 'border-2 border-action bg-surface' : 'border border-border bg-surface'}`}>
              {s.done ? <Icon name="check" size={16} color={color.onPrimary} /> : null}
            </View>
            <View className={`h-0.5 flex-1 ${i === steps.length - 1 ? '' : steps[i + 1]!.done ? 'bg-action' : 'bg-border'}`} />
          </View>
          <AppText variant="caption" tone={s.done || i === at ? 'ink' : 'muted'} weight={i === at ? 'bold' : 'regular'} className="text-center">{s.label}</AppText>
        </View>
      ))}
    </View>
  );
}
