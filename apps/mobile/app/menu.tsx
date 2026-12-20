import { useState } from 'react';
import { DEPT_LABEL } from '@/lib/labels3';
import { ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ROLE_LABEL } from '@atithi/shared';
import { AppText, BigButton, Card, Divider, HeaderIcon, ListRow, TextField } from '@/components';
import { pastel } from '@/theme';
import { useT } from '@/i18n/context';
import { useAuth } from '@/lib/auth';
import { useSession } from '@/lib/session';
import { api, currentStaff, setStaffPin } from '@/lib/api';
import { useApi } from '@/lib/store';
import { useSubmit } from '@/lib/useSubmit';
import { Sheet } from '@/components';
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
  const hotel = org?.venueType === 'hotel' || org?.venueType === 'unified';
  const rows: { icon: IconName; title: string; sub: string; path: string; show: boolean; group: string }[] = [
    { group: 'Run', icon: 'view-dashboard-outline', title: 'Command centre', sub: 'Money, rooms, outlets, people at a glance', path: '/command', show: can('reports.view') || can('approvals.manage') },
    { group: 'Run', icon: 'check-decagram-outline', title: 'Approvals', sub: 'Discounts, petty cash, leave, people joining', path: '/approvals', show: can('approvals.manage') },
    { group: 'Run', icon: 'phone-in-talk-outline', title: 'Enquiries', sub: 'Log calls & walk-ins, follow-ups', path: '/enquiries', show: can('enquiry.log') },
    { group: 'Run', icon: 'chart-timeline-variant', title: 'Forecast & reports', sub: 'Occupancy forecast, rates, GST, budget', path: '/insights', show: can('reports.view') },
    { group: 'Run', icon: 'chart-box-outline', title: 'Monthly reports', sub: 'Revenue, occupancy, food cost, lead sources', path: '/reports', show: can('reports.view') },
    { group: 'Hotel', icon: 'bed-outline', title: 'Rooms', sub: 'Reservations, check-in, guest bills', path: '/rooms', show: can('rooms.manage') },
    { group: 'Hotel', icon: 'broom', title: 'Housekeeping', sub: 'Dirty → clean → inspected', path: '/housekeeping', show: can('housekeeping.use') || can('rooms.manage') },
    { group: 'Hotel', icon: 'wrench-outline', title: 'Repairs & issues', sub: 'Maintenance, complaints, lost & found', path: '/tickets', show: can('maintenance.use') || can('rooms.manage') || can('housekeeping.use') || can('approvals.manage') },
    { group: 'Hotel', icon: 'weather-night', title: 'Night audit', sub: 'Close the day, count cash', path: '/night-audit', show: can('money.view') || can('approvals.manage') },
    { group: 'Hotel', icon: 'coffee-outline', title: 'Cafe & restaurant', sub: 'Tables, orders, kitchen, bills', path: '/cafe', show: can('pos.use') },
    { group: 'Hotel', icon: 'star-outline', title: 'Guest feedback & QR menu', sub: 'Ratings, feedback QR, menu QR', path: '/feedback', show: can('reports.view') || can('approvals.manage') },
    { group: 'Team', icon: 'account-hard-hat-outline', title: 'Staff board', sub: 'Who is in today, by department', path: '/board', show: can('hrms.manage') || can('reports.view') || can('approvals.manage') },
    { group: 'Team', icon: 'account-cog-outline', title: 'Staff & payroll', sub: 'Register, shifts, attendance, payroll', path: '/hr', show: can('hrms.manage') },
    { group: 'Team', icon: 'notebook-outline', title: 'Registers', sub: 'Handover, petty cash, gate, leave', path: '/logs', show: true },
    { group: 'Team', icon: 'checkbox-marked-outline', title: 'Tasks', sub: 'Team to-do list', path: '/tasks', show: can('self.service') },
    { group: 'Team', icon: 'account-group-outline', title: 'Team & logins', sub: 'Roles, property code, remove access', path: '/team', show: can('org.manage') },
    { group: 'Stock', icon: 'warehouse', title: 'Stock by place', sub: 'Main store, outlet stores, transfers', path: '/stock/places', show: can('inventory.view') },
    { group: 'Stock', icon: 'cart-outline', title: 'Purchase orders & suppliers', sub: 'Order what you need', path: '/stock/pos', show: can('inventory.view') },
    { group: 'Stock', icon: 'book-open-variant', title: 'Menus & recipes', sub: 'Per-plate raw material, food cost', path: '/stock/packages', show: can('inventory.view') },
    { group: 'Settings', icon: 'office-building-cog-outline', title: 'Set up property', sub: 'Outlets, room types, floors, limits', path: '/setup', show: can('org.manage') },
    { group: 'Settings', icon: 'party-popper', title: 'Halls, GST & UPI', sub: 'Banquet halls, hold time', path: '/settings', show: true },
    { group: 'Settings', icon: 'file-excel-outline', title: 'Excel in / out', sub: 'Import rooms, staff, stock; export reports', path: '/io', show: can('org.manage') || can('reports.view') || can('hrms.manage') || can('inventory.manage') },
    { group: 'Settings', icon: 'robot-outline', title: 'Claude / ChatGPT', sub: 'Ask about your business (read-only)', path: '/ai', show: can('ai.connect') },
    { group: 'Settings', icon: 'timeline-text-outline', title: 'Activity', sub: 'Who did what', path: '/activity', show: can('approvals.manage') || can('reports.view') },
    { group: 'Settings', icon: 'domain', title: 'All properties', sub: 'Compare your hotels', path: '/group', show: (me?.orgs.filter((o) => ['owner', 'manager', 'accounts'].includes(o.role)).length ?? 0) > 1 },
    { group: 'Settings', icon: 'shield-account-outline', title: 'Privacy & my data', sub: 'Download or delete', path: '/privacy', show: true },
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
      <PinCard />
      {['Run', 'Hotel', 'Team', 'Stock', 'Settings'].map((g) => {
        const list = rows.filter((r) => r.group === g && r.show && (r.group !== 'Hotel' || hotel || ['/cafe', '/feedback', '/tickets'].includes(r.path)));
        return list.length ? (
          <Card key={g} tag={g} className="mt-3">
            {list.map((r, i) => (
              <View key={r.path}>
                {i ? <Divider /> : null}
                <ListRow icon={r.icon} title={r.title} subtitle={r.sub} onPress={() => go(r.path)} />
              </View>
            ))}
          </Card>
        ) : null;
      })}
      <Card className="mt-3">
        <ListRow icon="translate" title={lang === 'en' ? 'हिंदी में देखें' : 'Switch to English'} subtitle="Language" onPress={() => setLang(lang === 'en' ? 'hi' : 'en')} />
      </Card>
      {can('crm.manage') ? (
        <View className="mt-3 flex-row items-end gap-2">
          <View className="flex-1"><TextField label="Find a guest by mobile" value={q} onChangeText={setQ} keyboardType="phone-pad" icon="magnify" /></View>
          <BigButton compact icon="arrow-right" label="Go" onPress={() => go(`/customer/${q.replace(/\D/g, '').slice(-10)}`)} disabled={q.replace(/\D/g, '').length < 10} disabledReason="10-digit number" />
        </View>
      ) : null}
      <View className="flex-1" />
      <ListRow icon="logout" iconBg={pastel.dangerSoft} iconColor={pastel.danger} title="Sign out" onPress={() => { setStaffPin(null); router.back(); void signOut(); }} />
    </ScrollView>
  );
}

/** Shared front-desk phone: staff tap their name and 4-digit PIN; their work is recorded under their name. */
function PinCard() {
  const { data } = useApi<{ staff: { id: string; name: string; department: string }[] }>('/v1/team/pin-staff');
  const [who, setWho] = useState(currentStaff());
  const [pick, setPick] = useState<{ id: string; name: string } | null>(null);
  const [pin, setPin] = useState('');
  const { run, busy } = useSubmit();
  const [err, setErr] = useState<string>();
  if (!data?.staff.length) return null;
  const check = async () => {
    if (!pick) return;
    setErr(undefined);
    setStaffPin({ id: pick.id, name: pick.name, pin });
    const r = await run(() => api.post<{ name: string }>('/v1/team/pin-check'), `Hello ${pick.name}`);
    if (r) {
      setWho(currentStaff());
      setPick(null);
      setPin('');
    } else {
      setStaffPin(null);
      setErr('Wrong PIN');
    }
  };
  return (
    <>
      <Card className="mt-3" tag="Shared phone" title={who ? `Now using: ${who.name}` : 'Who is using this phone?'} right={who ? <BigButton compact variant="soft" label="Done" onPress={() => { setStaffPin(null); setWho(null); }} /> : undefined}>
        <View className="flex-row flex-wrap gap-2">
          {data.staff.filter((s) => s.id !== who?.id).slice(0, 12).map((s) => <BigButton key={s.id} compact variant="soft" icon="account-outline" label={s.name} onPress={() => { setPick(s); setPin(''); setErr(undefined); }} />)}
        </View>
      </Card>
      <Sheet visible={!!pick} onClose={() => setPick(null)} title={pick ? `PIN for ${pick.name}` : ''}>
        {pick ? <AppText variant="caption" tone="muted">{DEPT_LABEL[data.staff.find((s) => s.id === pick.id)?.department ?? ''] ?? ''}</AppText> : null}
        <TextField label="4-digit PIN" value={pin} onChangeText={(v) => setPin(v.replace(/\D/g, '').slice(0, 4))} keyboardType="number-pad" secureTextEntry maxLength={4} autoFocus error={err} style={{ fontSize: 28, letterSpacing: 12, fontFamily: 'NotoSans-Bold' }} />
        <BigButton icon="login-variant" label="Switch" onPress={check} loading={busy} disabled={pin.length !== 4} disabledReason="Enter 4 digits" />
      </Sheet>
    </>
  );
}
