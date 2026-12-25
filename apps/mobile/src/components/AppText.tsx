import type { ReactNode } from 'react';
import { Text, type TextProps } from 'react-native';
import { useT } from '@/i18n/context';

type Variant = 'tag' | 'caption' | 'label' | 'body' | 'bodyLg' | 'title' | 'headline' | 'display';
type Weight = 'regular' | 'medium' | 'bold';
type Tone = 'ink' | 'muted' | 'subtle' | 'inverse' | 'primary' | 'danger' | 'success' | 'warning' | 'onHeader' | 'onHeaderMuted';

const SIZE: Record<Variant, string> = { tag: 'text-tag', caption: 'text-caption', label: 'text-label', body: 'text-body', bodyLg: 'text-body-lg', title: 'text-title', headline: 'text-headline', display: 'text-display' };
const TONE: Record<Tone, string> = { ink: 'text-ink', muted: 'text-ink-muted', subtle: 'text-ink-subtle', inverse: 'text-ink-inverse', primary: 'text-primary', danger: 'text-danger', success: 'text-success', warning: 'text-warning', onHeader: 'text-header-fg', onHeaderMuted: 'text-header-muted' };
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

/** Joins what the screen wrote as one phrase ("3", " of ", "10") and translates it; nested pieces translate themselves. */
function say(children: ReactNode, tr: (s: string) => string): ReactNode {
  if (typeof children === 'string') return tr(children);
  if (!Array.isArray(children)) return children;
  const plain = children.filter((c) => c !== null && c !== undefined && typeof c !== 'boolean') as ReactNode[];
  if (plain.every((c) => typeof c === 'string' || typeof c === 'number')) return tr(plain.join(''));
  return children.map((c: ReactNode) => (typeof c === 'string' ? tr(c) : c));
}

/** All app text goes through this, so size, colour, font and language stay consistent. */
export function AppText({ variant = 'body', weight = 'regular', tone = 'ink', className = '', style, tabular, caps, children, ...rest }: AppTextProps) {
  const { lang, tr } = useT();
  return (
    <Text
      textBreakStrategy={variant === 'title' || variant === 'headline' ? 'balanced' : 'highQuality'}
      {...rest}
      className={`${SIZE[variant]} ${TONE[tone]} ${className}`}
      style={[{ fontFamily: FONT[weight] }, tabular ? { fontVariant: ['tabular-nums'] } : null, caps ? { textTransform: 'uppercase', letterSpacing: lang === 'hi' ? 0 : 1 } : null, style]}
    >
      {say(children, tr)}
    </Text>
  );
}
