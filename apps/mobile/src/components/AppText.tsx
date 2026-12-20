import { Text, type TextProps } from 'react-native';

type Variant = 'tag' | 'caption' | 'label' | 'body' | 'bodyLg' | 'title' | 'headline' | 'display';
type Weight = 'regular' | 'medium' | 'bold';
type Tone = 'ink' | 'muted' | 'subtle' | 'inverse' | 'primary' | 'danger' | 'success' | 'warning';

const SIZE: Record<Variant, string> = { tag: 'text-tag', caption: 'text-caption', label: 'text-label', body: 'text-body', bodyLg: 'text-body-lg', title: 'text-title', headline: 'text-headline', display: 'text-display' };
const TONE: Record<Tone, string> = { ink: 'text-ink', muted: 'text-ink-muted', subtle: 'text-ink-subtle', inverse: 'text-ink-inverse', primary: 'text-primary', danger: 'text-danger', success: 'text-success', warning: 'text-warning' };
const FONT: Record<Weight, string> = { regular: 'NotoSans', medium: 'NotoSans-Medium', bold: 'NotoSans-Bold' };

export interface AppTextProps extends TextProps {
  variant?: Variant;
  weight?: Weight;
  tone?: Tone;
  className?: string;
  /** Same-width digits so amounts don't jiggle when they change. */
  tabular?: boolean;
  /** Tiny uppercase grey tag style (`WEDDING · 400 PAX`). */
  caps?: boolean;
}

/** All app text goes through this, so size, colour and font stay consistent. */
export function AppText({ variant = 'body', weight = 'regular', tone = 'ink', className = '', style, tabular, caps, ...rest }: AppTextProps) {
  return (
    <Text
      textBreakStrategy={variant === 'title' || variant === 'headline' ? 'balanced' : 'highQuality'}
      {...rest}
      className={`${SIZE[variant]} ${TONE[tone]} ${className}`}
      style={[{ fontFamily: FONT[weight] }, tabular ? { fontVariant: ['tabular-nums'] } : null, caps ? { textTransform: 'uppercase', letterSpacing: 1 } : null, style]}
    />
  );
}
