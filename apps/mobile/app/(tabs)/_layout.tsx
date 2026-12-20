import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Tabs, type BottomTabBarProps } from 'expo-router/js-tabs';
import { useT } from '@/i18n/context';
import { useSession } from '@/lib/session';
import { BottomBar, IconTile, Sheet, type BottomBarItem } from '@/components';

type TabName = 'index' | 'leads' | 'calendar' | 'stock';
const ICONS: Record<TabName, BottomBarItem['icon']> = { index: 'home-variant-outline', leads: 'account-search-outline', calendar: 'calendar-month-outline', stock: 'package-variant-closed' };

export const unstable_settings = { initialRouteName: 'index' };

/** Home · Leads · [+] · Calendar · Stock. Tabs a role cannot use are hidden (kitchen sees no Leads). */
export default function TabsLayout() {
  const { t } = useT();
  const { can } = useSession();
  const [quick, setQuick] = useState(false);
  const label: Record<TabName, string> = { index: t('nav.home'), leads: t('nav.leads'), calendar: t('nav.calendar'), stock: t('nav.stock') };
  const visible: TabName[] = (['index', 'leads', 'calendar', 'stock'] as const).filter((n) => (n === 'leads' ? can('crm.manage') : n === 'stock' ? can('inventory.view') : true));
  const go = (path: string) => {
    setQuick(false);
    router.push(path as never);
  };
  const bar = ({ state, navigateToTab }: BottomTabBarProps) => {
    const current = state.routes[state.index]?.name;
    const items = visible.map<BottomBarItem>((name) => ({
      key: name, icon: ICONS[name], label: label[name], selected: current === name,
      onPress: () => {
        const route = state.routes.find((r) => r.name === name);
        if (route) navigateToTab(route.key);
      },
    }));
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
        <View className="flex-row gap-3">
          {can('crm.manage') ? <IconTile icon="account-plus-outline" label="Lead / enquiry" onPress={() => go('/lead/new')} testID="quick-lead" /> : null}
          {can('crm.manage') ? <IconTile icon="calendar-plus" label="Booking" onPress={() => go('/booking/new')} testID="quick-booking" /> : null}
        </View>
        <View className="flex-row gap-3">
          {can('inventory.manage') ? <IconTile icon="truck-delivery-outline" label="Stock in" onPress={() => go('/stock/move?type=purchase')} /> : null}
          {can('inventory.manage') ? <IconTile icon="silverware-fork-knife" label="Issue to kitchen" onPress={() => go('/stock/move?type=issue')} /> : null}
          {can('inventory.manage') ? <IconTile icon="delete-variant" label="Wastage" onPress={() => go('/stock/move?type=wastage')} /> : null}
        </View>
        <View className="flex-row gap-3">
          {can('pos.use') ? <IconTile icon="coffee-outline" label="Cafe order" onPress={() => go('/cafe')} /> : null}
          {can('rooms.manage') ? <IconTile icon="bed-outline" label="Room stay" onPress={() => go('/rooms')} /> : null}
          {can('self.service') ? <IconTile icon="checkbox-marked-outline" label="Task" onPress={() => go('/tasks')} /> : null}
        </View>
      </Sheet>
    </>
  );
}
