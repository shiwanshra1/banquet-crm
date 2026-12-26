import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Tabs, type BottomTabBarProps } from 'expo-router/js-tabs';
import { useT } from '@/i18n/context';
import { useSession } from '@/lib/session';
import { quickFor, TAB_WORD, tabsFor } from '@/lib/pages';
import { BottomBar, IconTile, Sheet, type BottomBarItem } from '@/components';

export const unstable_settings = { initialRouteName: 'index' };
/** Pages that live inside the tab bar; the other tabs open their page on top, with a back button. */
const INSIDE = ['leads', 'calendar', 'stock'];

/** Home and the three pages this job opens most, around a raised + button with three things to add. */
export default function TabsLayout() {
  const { t } = useT();
  const { can, role, org, me } = useSession();
  const [quick, setQuick] = useState(false);
  const pages = tabsFor(role, { can, venueType: org?.venueType, properties: me?.orgs.length ?? 1 });
  const adds = quickFor(role, can, org?.venueType);
  const bar = ({ state, navigateToTab }: BottomTabBarProps) => {
    const current = state.routes[state.index]?.name;
    const to = (name: string) => {
      const route = state.routes.find((r) => r.name === name);
      if (route) navigateToTab(route.key);
    };
    const items: BottomBarItem[] = [
      { key: 'index', icon: 'home-variant-outline', label: t('nav.home'), selected: current === 'index', onPress: () => to('index') },
      ...pages.map<BottomBarItem>((p) => {
        const name = p.path.slice(1);
        const inside = INSIDE.includes(name);
        return { key: name.replace('/', '-'), icon: p.icon, label: TAB_WORD[p.path] ?? p.title, selected: inside && current === name, onPress: () => (inside ? to(name) : router.push(p.path as never)) };
      }),
    ];
    return <BottomBar items={items} centre={{ icon: 'plus', label: t('nav.new'), onPress: () => setQuick(true) }} />;
  };
  return (
    <>
      <Tabs backBehavior="initialRoute" screenOptions={{ headerShown: false }} tabBar={bar}>
        <Tabs.Screen name="index" />
        <Tabs.Screen name="leads" />
        <Tabs.Screen name="calendar" />
        <Tabs.Screen name="stock" />
      </Tabs>
      <Sheet visible={quick} onClose={() => setQuick(false)} title="Add new">
        <View className="flex-row gap-2">
          {adds.map((q) => <IconTile key={q.path} icon={q.icon} label={q.label} testID={`quick-${q.path.split('?')[0]!.slice(1).replace('/', '-')}`} onPress={() => { setQuick(false); router.push(q.path as never); }} />)}
        </View>
      </Sheet>
    </>
  );
}
