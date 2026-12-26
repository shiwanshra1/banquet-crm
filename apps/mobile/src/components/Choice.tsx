import { useState } from 'react';
import { TextInput, View } from 'react-native';
import { color, useTheme } from '@/theme';
import { useT } from '@/i18n/context';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';
import { PressScale } from './motion/PressScale';
import { optionIcon } from './optionIcons';

export interface Option<T extends string> {
  value: T;
  label: string;
  icon?: IconName;
}

/** Grouped segmented control: one pill holding 2–4 views of the same page, the open one raised. */
export function Segmented<T extends string>({ options, value, onChange, testID }: { options: readonly Option<T>[]; value: T; onChange: (v: T) => void; testID?: string }) {
  useTheme();
  // Four words with icons do not fit on a small phone: the words win.
  const icons = options.length <= 3;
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
            hitSlop={4}
            className={`flex-1 flex-row items-center justify-center gap-1 rounded-chip px-1 ${on ? 'bg-surface' : ''}`}
            style={[{ minHeight: 44 }, on ? { elevation: 1 } : null]}
          >
            {o.icon && icons ? <Icon name={o.icon} size={18} color={on ? color.action : color.inkMuted} /> : null}
            <AppText variant={options.length > 3 ? 'caption' : 'label'} weight={on ? 'bold' : 'medium'} tone={on ? 'primary' : 'muted'} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
              {o.label}
            </AppText>
          </PressScale>
        );
      })}
    </View>
  );
}

const longestWord = (labels: string[]) => Math.max(1, ...labels.flatMap((l) => l.split(/[\s/]+/).map((w) => w.length)));

/**
 * Pick one from a grid of small picture tiles: drawing on top, word below, four in a row where they fit
 * (three when the words are long). A long list gets a search box above it. Never radio buttons.
 */
export function ChipPicker<T extends string>({ label, options, value, onChange, error, icon }: { label?: string; options: readonly Option<T>[]; value: T | undefined; onChange: (v: T) => void; scroll?: boolean; error?: string; /** Picture for options that have none of their own. */ icon?: IconName }) {
  useTheme();
  const [w, setW] = useState(0);
  const [q, setQ] = useState('');
  const [all, setAll] = useState(false);
  const word = longestWord(options.map((o) => o.label));
  const cols = options.length <= 3 ? Math.max(2, options.length) : w > 0 && (w < 280 || (w < 480 && word > 10)) ? 3 : w > 600 ? 6 : 4;
  const long = options.length > 12;
  const hit = q.trim() ? options.filter((o) => o.label.toLowerCase().includes(q.trim().toLowerCase())) : options;
  // The chosen tile is always on screen, even when the list is folded.
  const folded = long && !all && !q.trim();
  const first = hit.slice(0, 11);
  const shown = !folded ? hit : value && !first.some((o) => o.value === value) ? [...hit.filter((o) => o.value === value), ...first.slice(0, 10)] : first;
  const tile = w > 0 ? Math.floor((w - 8 * (cols - 1)) / cols) : undefined;
  return (
    <View className="gap-2" onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {label ? (
        <AppText variant="label" weight="medium" tone={error ? 'danger' : 'muted'}>
          {label}
          {error ? ` · ${error}` : ''}
        </AppText>
      ) : error ? (
        <AppText variant="caption" tone="danger">{error}</AppText>
      ) : null}
      {long ? <SearchBox value={q} onChange={setQ} placeholder="Search" /> : null}
      {w > 0 ? (
        <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup">
          {shown.map((o) => {
            const on = o.value === value;
            return (
              <PressScale
                key={o.value}
                tick
                onPress={() => onChange(o.value)}
                accessibilityRole="radio"
                accessibilityLabel={o.label}
                accessibilityState={{ selected: on, checked: on }}
                className={`items-center justify-center gap-1 rounded-tile border-2 px-1 py-2 ${on ? 'border-primary bg-primary-soft' : 'border-border bg-surface'}`}
                style={{ width: tile, minHeight: 72 }}
              >
                <Icon name={o.icon ?? optionIcon(o.value) ?? icon ?? 'shape-outline'} size={26} color={on ? color.action : color.primary} />
                <AppText variant="tag" weight={on ? 'bold' : 'medium'} tone={on ? 'primary' : 'ink'} className="text-center" numberOfLines={3}>
                  {o.label}
                </AppText>
                {on ? (
                  <View className="absolute right-1 top-1">
                    <Icon name="check-circle" size={16} color={color.action} />
                  </View>
                ) : null}
              </PressScale>
            );
          })}
          {folded && hit.length > shown.length ? (
            <PressScale tick onPress={() => setAll(true)} accessibilityRole="button" className="items-center justify-center gap-1 rounded-tile border-2 border-border bg-surface-muted px-1 py-2" style={{ width: tile, minHeight: 72 }}>
              <Icon name="chevron-down" size={26} color={color.primary} />
              <AppText variant="tag" weight="medium" tone="primary">All {hit.length}</AppText>
            </PressScale>
          ) : null}
          {!hit.length ? <AppText variant="caption" tone="muted">{q.trim() ? `Nothing matches “${q.trim()}”.` : 'Nothing to pick yet.'}</AppText> : null}
        </View>
      ) : null}
    </View>
  );
}

/**
 * Search box: soft inset pill, icon first, a cross to clear.
 * Look adapted from Uiverse.io (MIT License), repainted: Blue Surface fill, Border Blue edge.
 */
export function SearchBox({ value, onChange, placeholder, autoFocus, testID, onSubmit }: { value: string; onChange: (v: string) => void; placeholder: string; autoFocus?: boolean; testID?: string; onSubmit?: () => void }) {
  useTheme();
  const { tr } = useT();
  const [focused, setFocused] = useState(false);
  return (
    <View className={`flex-row items-center gap-2 rounded-chip border-2 bg-surface-muted pl-4 ${focused ? 'border-action' : 'border-border'}`} style={{ minHeight: 48 }}>
      <Icon name="magnify" size={22} color={color.primary} />
      <TextInput
        testID={testID}
        value={value}
        onChangeText={onChange}
        onSubmitEditing={onSubmit}
        placeholder={tr(placeholder)}
        placeholderTextColor={color.inkMuted}
        accessibilityLabel={placeholder}
        autoFocus={autoFocus}
        autoCorrect={false}
        returnKeyType="search"
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={{ flex: 1, fontFamily: 'NotoSans', fontSize: 17, color: color.ink, paddingVertical: 8 }}
      />
      {value ? (
        <PressScale onPress={() => onChange('')} accessibilityRole="button" accessibilityLabel="Clear search" className="items-center justify-center" style={{ width: 48, height: 48 }}>
          <Icon name="close-circle" size={20} color={color.inkMuted} />
        </PressScale>
      ) : (
        <View style={{ width: 8 }} />
      )}
    </View>
  );
}
