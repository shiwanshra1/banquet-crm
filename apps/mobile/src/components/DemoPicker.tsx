import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { color, useTheme } from '@/theme';
import { useT } from '@/i18n/context';
import { useAuth } from '@/lib/auth';
import { DEMO_PLACES } from '@/lib/demo';
import { AppText } from './AppText';
import { BigButton } from './BigButton';
import { Divider, ListRow } from './Bits';
import { Card } from './Card';
import { Icon } from './Icon';

/** The demo app's first screen, in place of sign-in: tap a job to see the app as that person. */
export function DemoPicker() {
  useTheme();
  const { lang, setLang } = useT();
  const { signInDemo } = useAuth();
  const insets = useSafeAreaInsets();
  const [going, setGoing] = useState(false);
  const enter = (login: string, name: string) => {
    if (going) return;
    setGoing(true);
    void signInDemo(login, name).finally(() => setGoing(false));
  };
  return (
    <ScrollView className="flex-1 bg-background" contentContainerStyle={{ padding: 16, gap: 16, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24 }}>
      <View className="flex-row items-center gap-2">
        <Icon name="silverware-variant" size={28} color={color.primary} />
        <AppText variant="headline" weight="bold" className="flex-1">AtithiFlow Demo</AppText>
        <BigButton compact variant="soft" icon="translate" label={lang === 'en' ? 'हिंदी' : 'English'} onPress={() => setLang(lang === 'en' ? 'hi' : 'en')} />
      </View>
      <View className="gap-1">
        <AppText variant="title" weight="bold">Who do you want to be?</AppText>
        <AppText tone="muted">Tap a job to see the app as that person. All names and numbers are made up, so try anything.</AppText>
      </View>
      {DEMO_PLACES.map((p) => (
        <Card key={p.place} tag={p.place}>
          <AppText variant="caption" tone="muted">{p.about}</AppText>
          {p.jobs.map((j, i) => (
            <View key={j.login}>
              {i ? <Divider /> : null}
              <ListRow icon={j.icon} title={j.job} subtitle={j.sees} right={<Icon name="chevron-right" size={24} color={color.inkMuted} />} onPress={() => enter(j.login, j.name)} testID={`job-${j.login}`} />
            </View>
          ))}
        </Card>
      ))}
    </ScrollView>
  );
}
