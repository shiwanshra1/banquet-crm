import { ScrollView, View } from 'react-native';
import { color } from '@/theme';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';
import { PressScale } from './motion/PressScale';

export interface Option<T extends string> {
  value: T;
  label: string;
  icon?: IconName;
}

/** Grouped segmented control: one pill holding 2–4 options, the selected one raised. */
export function Segmented<T extends string>({ options, value, onChange, testID }: { options: readonly Option<T>[]; value: T; onChange: (v: T) => void; testID?: string }) {
  return (
    <View testID={testID} accessibilityRole="tablist" className="flex-row rounded-chip bg-primary-soft p-1">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <PressScale
            key={o.value}
            tick
            onPress={() => onChange(o.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            className={`flex-1 flex-row items-center justify-center gap-1 rounded-chip px-2 ${on ? 'bg-surface' : ''}`}
            style={[{ minHeight: 44 }, on ? { elevation: 2 } : null]}
          >
            {o.icon ? <Icon name={o.icon} size={18} color={on ? color.primary : color.inkMuted} /> : null}
            <AppText variant="label" weight={on ? 'bold' : 'medium'} tone={on ? 'primary' : 'muted'} numberOfLines={1}>
              {o.label}
            </AppText>
          </PressScale>
        );
      })}
    </View>
  );
}

/** Wrapping chips to pick one (or several with `multi`). */
export function ChipPicker<T extends string>({ label, options, value, onChange, scroll, error }: { label?: string; options: readonly Option<T>[]; value: T | undefined; onChange: (v: T) => void; scroll?: boolean; error?: string }) {
  const chips = options.map((o) => {
    const on = o.value === value;
    return (
      <PressScale
        key={o.value}
        tick
        onPress={() => onChange(o.value)}
        accessibilityRole="radio"
        accessibilityState={{ selected: on }}
        className={`flex-row items-center gap-1 rounded-chip border px-4 ${on ? 'border-primary bg-primary' : 'border-border bg-surface'}`}
        style={{ minHeight: 44 }}
      >
        {o.icon ? <Icon name={o.icon} size={18} color={on ? color.onPrimary : color.inkMuted} /> : null}
        <AppText variant="label" weight="medium" tone={on ? 'inverse' : 'ink'}>
          {o.label}
        </AppText>
      </PressScale>
    );
  });
  return (
    <View className="gap-2">
      {label ? (
        <AppText variant="label" weight="medium" tone={error ? 'danger' : 'muted'}>
          {label}
          {error ? ` — ${error}` : ''}
        </AppText>
      ) : null}
      {scroll ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: 16 }}>
          {chips}
        </ScrollView>
      ) : (
        <View className="flex-row flex-wrap gap-2">{chips}</View>
      )}
    </View>
  );
}
