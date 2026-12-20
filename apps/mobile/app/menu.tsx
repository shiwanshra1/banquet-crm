import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ROLE_LABEL } from '@atithi/shared';
import { AppText, BigButton, Card, Divider, HeaderIcon, ListRow, TextField } from '@/components';
import { pastel } from '@/theme';
import { useT } from '@/i18n/context';
import { useAuth } from '@/lib/auth';
import { useSession } from '@/lib/session';
import type { IconName } from '@/components';

/** Side menu: property switcher, settings, team, privacy, Phase 2 previews, sign out. */
export default function Menu() {
  const insets = useSafeAreaInsets();
  const { user, signOut } = useAuth();
  const { me, org, switchOrg, can } = useSession();
  const { lang, setLang } = useT();
  const [q, setQ] = useState('');
  const go = (p: string) => {
    router.back();
    setTimeout(() => router.push(p as never), 50);
  };
  const rows: { icon: IconName; title: string; sub: string; path: string; show: boolean }[] = [
    { icon: 'chart-box-outline', title: 'Reports', sub: 'Revenue, occupancy, food cost, lead sources', path: '/reports', show: can('reports.view') },
    { icon: 'account-hard-hat-outline', title: 'Staff & attendance', sub: 'Register, shifts, payroll', path: '/hr', show: can('hrms.manage') },
    { icon: 'checkbox-marked-outline', title: 'Tasks', sub: 'Team to-do list', path: '/tasks', show: can('self.service') },
    { icon: 'coffee-outline', title: 'Cafe', sub: 'Tables, orders, kitchen, bills', path: '/cafe', show: can('pos.use') },
    { icon: 'bed-outline', title: 'Rooms', sub: 'Reservations, check-in, occupancy', path: '/rooms', show: can('rooms.manage') },
    { icon: 'office-building-cog-outline', title: 'Property & halls', sub: 'GST, UPI, hold time, halls', path: '/settings', show: true },
    { icon: 'account-group-outline', title: 'Team', sub: 'Invite staff with a code, roles', path: '/team', show: can('org.manage') },
    { icon: 'cart-outline', title: 'Purchase orders & suppliers', sub: 'Order what you need', path: '/stock/pos', show: can('inventory.view') },
    { icon: 'book-open-variant', title: 'Menus & recipes', sub: 'Per-plate raw material, food cost', path: '/stock/packages', show: can('inventory.view') },
    { icon: 'shield-account-outline', title: 'Privacy & my data', sub: 'Download or delete', path: '/privacy', show: true },
  ];
  return (
    <ScrollView className="flex-1 bg-background" keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 16, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 8 }}>
      <View className="flex-row items-center">
        <AppText variant="headline" weight="bold" className="flex-1">Menu</AppText>
        <HeaderIcon icon="close" label="Close" onPress={() => router.back()} />
      </View>
      <Card green className="mt-2">
        <AppText weight="bold">{user?.name}</AppText>
        <AppText variant="caption" tone="muted">{user?.email}{org ? ` · ${ROLE_LABEL[org.role]}` : ''}{user?.demo ? ' · demo' : ''}</AppText>
      </Card>
      {me && me.orgs.length > 1 ? (
        <Card title="Properties" className="mt-3">
          {me.orgs.map((o) => (
            <ListRow key={o.id} icon={o.id === org?.id ? 'check-circle' : 'office-building-outline'} iconBg={o.id === org?.id ? pastel.leafSoft : undefined} iconColor={o.id === org?.id ? pastel.leafText : undefined} title={o.name} subtitle={`${o.city} · ${ROLE_LABEL[o.role]}`} onPress={() => { switchOrg(o.id); router.back(); }} />
          ))}
        </Card>
      ) : null}
      <Card className="mt-3">
        {rows.filter((r) => r.show).map((r, i) => (
          <View key={r.path}>
            {i ? <Divider /> : null}
            <ListRow icon={r.icon} title={r.title} subtitle={r.sub} onPress={() => go(r.path)} />
          </View>
        ))}
        <Divider />
        <ListRow icon="translate" title={lang === 'en' ? 'हिंदी में देखें' : 'Switch to English'} subtitle="Language" onPress={() => setLang(lang === 'en' ? 'hi' : 'en')} />
      </Card>
      {can('crm.manage') ? (
        <View className="mt-3 flex-row items-end gap-2">
          <View className="flex-1"><TextField label="Find a guest by mobile" value={q} onChangeText={setQ} keyboardType="phone-pad" icon="magnify" /></View>
          <BigButton compact icon="arrow-right" label="Go" onPress={() => go(`/customer/${q.replace(/\D/g, '').slice(-10)}`)} disabled={q.replace(/\D/g, '').length < 10} disabledReason="10-digit number" />
        </View>
      ) : null}
      <View className="flex-1" />
      <ListRow icon="logout" iconBg={pastel.dangerSoft} iconColor={pastel.danger} title="Sign out" onPress={() => { router.back(); void signOut(); }} />
    </ScrollView>
  );
}
