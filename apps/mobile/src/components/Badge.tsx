import { View } from 'react-native';
import { statusColor, pastel } from '@/theme';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';

type Tone = 'blue' | 'green' | 'sun' | 'peach' | 'lavender' | 'danger' | 'grey';
const TONES: Record<Tone, { bg: string; fg: string }> = {
  blue: { bg: pastel.blueSoft, fg: pastel.blueText },
  green: { bg: pastel.leafSoft, fg: pastel.leafText },
  sun: { bg: pastel.sun, fg: pastel.amber },
  peach: { bg: pastel.peach, fg: pastel.amber },
  lavender: { bg: pastel.lavender, fg: pastel.night },
  danger: { bg: pastel.dangerSoft, fg: pastel.danger },
  grey: { bg: '#EEF2F7', fg: pastel.inkMuted },
};

/** Small pill: always a word (never colour alone), optional icon. */
export function Badge({ label, tone = 'blue', icon }: { label: string; tone?: Tone; icon?: IconName }) {
  const c = TONES[tone];
  return (
    <View className="flex-row items-center gap-1 self-start rounded-chip px-2.5 py-1" style={{ backgroundColor: c.bg }}>
      {icon ? <Icon name={icon} size={14} color={c.fg} /> : null}
      <AppText variant="tag" weight="bold" style={{ color: c.fg }}>
        {label}
      </AppText>
    </View>
  );
}

const STATUS_ICON: Record<string, IconName> = { hold: 'timer-sand', confirmed: 'check-decagram', completed: 'flag-checkered', cancelled: 'close-circle-outline', free: 'circle-outline' };
const STATUS_WORD: Record<string, string> = { hold: 'On hold', confirmed: 'Confirmed', completed: 'Completed', cancelled: 'Cancelled', free: 'Free' };

export function StatusBadge({ status }: { status: string }) {
  const c = statusColor[status as keyof typeof statusColor] ?? statusColor.free;
  return (
    <View className="flex-row items-center gap-1 self-start rounded-chip px-2.5 py-1" style={{ backgroundColor: c.bg }}>
      <Icon name={STATUS_ICON[status] ?? 'circle-outline'} size={14} color={c.fg} />
      <AppText variant="tag" weight="bold" style={{ color: c.fg }}>
        {STATUS_WORD[status] ?? status}
      </AppText>
    </View>
  );
}

export function TierBadge({ tier, score }: { tier: 'hot' | 'warm' | 'cold'; score?: number }) {
  const map = { hot: { tone: 'peach', icon: 'fire', word: 'Hot' }, warm: { tone: 'sun', icon: 'white-balance-sunny', word: 'Warm' }, cold: { tone: 'blue', icon: 'snowflake', word: 'Cold' } } as const;
  const m = map[tier];
  return <Badge tone={m.tone} icon={m.icon} label={score === undefined ? m.word : `${m.word} · ${score}%`} />;
}
