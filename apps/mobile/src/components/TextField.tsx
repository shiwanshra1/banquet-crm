import { forwardRef, useEffect, useImperativeHandle, useState } from 'react';
import { TextInput, View, type TextInputProps } from 'react-native';
import Animated from 'react-native-reanimated';
import { color } from '@/theme';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';
import { useShake } from './motion/useShake';

export interface FieldHandle {
  shake: () => void;
}

/** Labelled input. When `error` appears the field shakes once (with a haptic) and shows why below. */
export const TextField = forwardRef<FieldHandle, TextInputProps & { label: string; error?: string; hint?: string; prefix?: string; icon?: IconName; testID?: string }>(function TextField({ label, error, hint, prefix, icon, style, ...rest }, ref) {
  const { style: shakeStyle, shake } = useShake();
  const [focused, setFocused] = useState(false);
  useImperativeHandle(ref, () => ({ shake }), [shake]);
  useEffect(() => {
    if (error) shake();
  }, [error]);
  const border = error ? 'border-danger' : focused ? 'border-primary' : 'border-border';
  return (
    <View className="gap-1">
      <AppText variant="label" weight="medium" tone="muted">
        {label}
      </AppText>
      <Animated.View style={shakeStyle} className={`min-h-tap flex-row items-center gap-2 rounded-button border-2 bg-surface px-3 ${border}`}>
        {icon ? <Icon name={icon} size={20} color={color.inkMuted} /> : null}
        {prefix ? (
          <AppText weight="medium" tone="muted">
            {prefix}
          </AppText>
        ) : null}
        <TextInput
          placeholderTextColor={color.inkSubtle}
          accessibilityLabel={label}
          {...rest}
          onFocus={(e) => {
            setFocused(true);
            rest.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            rest.onBlur?.(e);
          }}
          style={[{ flex: 1, fontFamily: 'NotoSans', fontSize: 16, color: color.ink, paddingVertical: 12 }, rest.multiline ? { minHeight: 88, textAlignVertical: 'top' } : null, style]}
        />
      </Animated.View>
      {error ? (
        <View className="flex-row items-center gap-1">
          <Icon name="alert-circle-outline" size={16} color={color.danger} />
          <AppText variant="caption" tone="danger">
            {error}
          </AppText>
        </View>
      ) : hint ? (
        <AppText variant="caption" tone="subtle">
          {hint}
        </AppText>
      ) : null}
    </View>
  );
});
