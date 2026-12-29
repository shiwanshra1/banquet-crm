import { useState } from 'react';
import { DEPT_LABEL } from '@/lib/labels3';
import { ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ROLE_LABEL } from '@atithi/shared';
import { AppText, BigButton, Card, Divider, HeaderIcon, ListRow, replayTours, Sheet, TextField, ThemeSwitch, useToast } from '@/components';
import { color, useTheme } from '@/theme';
import { useT } from '@/i18n/context';
import { useAuth } from '@/lib/auth';
import { isDemo, startAgain } from '@/lib/demo';
import { GROUPS, menuFor, tabsFor } from '@/lib/pages';
import { useSession } from '@/lib/session';
import { api, currentStaff, setStaffPin } from '@/lib/api';
import { useApi } from '@/lib/store';
import { useSubmit } from '@/lib/useSubmit';

/** Side menu: who you are, which property, then pages in short groups. Pages already in the tab bar are not repeated. Sign out is last. */
export default function Menu() {
  useTheme();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { user, signOut } = useAuth();
  const { me, org, role, switchOrg, can } = useSession();
  const { lang, setLang } = useT();
  const who = { can, venueType: org?.venueType, properties: me?.orgs.length ?? 1 };
  const tabs = tabsFor(role, who).map((p) => p.path);
  const pages = menuFor(who, tabs);
  const go = (p: string) => {
    router.back();
    setTimeout(() => router.push(p as never), 50);
  };
  const [resetting, setResetting] = useState(false);
  const leave = () => {
    setStaffPin(null);
    router.back();
    void signOut();
  };
  const again = async () => {
    if (resetting) return;
    setResetting(true);
    const ok = await startAgain();
    setResetting(false);
    toast(ok ? { message: 'The demo is as good as new' } : { message: 'Could not start again. Check the internet and try once more.', tone: 'error' });
    if (ok) leave();
  };
  const initials = (user?.name ?? user?.email ?? '?').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  return (
    <View className="flex-1 bg-background">
      <View className="flex-row items-center gap-1 bg-header px-1 pb-1" style={{ paddingTop: insets.top + 4 }}>
        <HeaderIcon icon="arrow-left" label="Back" onPress={() => router.back()} testID="back" />
        <AppText variant="title" weight="bold" tone="onHeader" className="flex-1 px-1">Menu</AppText>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: insets.bottom + 24 }}>
        <Card>
          <View className="flex-row items-center gap-4">
            <View className="h-14 w-14 items-center justify-center rounded-chip bg-primary-fill">
              <AppText variant="title" weight="bold" tone="inverse">{initials}</AppText>
            </View>
            <View className="flex-1">
              <AppText variant="bodyLg" weight="bold" numberOfLines={1}>{user?.name || user?.email}</AppText>
              <AppText variant="caption" tone="muted" numberOfLines={1}>{org ? `${ROLE_LABEL[org.role]}` : ''}{user?.demo ? ' · Demo' : ''}</AppText>
              {user?.name ? <AppText variant="caption" tone="muted" numberOfLines={1}>{user.email}</AppText> : null}
            </View>
          </View>
        </Card>
        {me && me.orgs.length > 1 ? (
          <Card tag="Switch property">
            {me.orgs.map((o, i) => (
              <View key={o.id}>
                {i ? <Divider /> : null}
                <ListRow icon={o.id === org?.id ? 'check-circle' : 'office-building-outline'} iconBg={o.id === org?.id ? color.successSoft : undefined} iconColor={o.id === org?.id ? color.success : undefined} title={o.name} subtitle={`${o.city} · ${ROLE_LABEL[o.role]}`} onPress={() => { switchOrg(o.id); router.back(); }} />
              </View>
            ))}
          </Card>
        ) : null}
        {me?.admin ? <Card tag="AtithiFlow"><ListRow icon="shield-crown-outline" title="Super admin" subtitle="All owners, sign-ins and complaints" onPress={() => go('/admin')} testID="menu-admin" /></Card> : null}
        <PinCard />
        {GROUPS.map((g) => {
          const rows = pages.filter((p) => p.group === g);
          return rows.length ? (
            <Card key={g} tag={g}>
              {rows.map((r, i) => (
                <View key={r.path}>
                  {i ? <Divider /> : null}
                  <ListRow icon={r.icon} title={r.title} onPress={() => go(r.path)} testID={`menu-${r.path.slice(1).replace('/', '-')}`} />
                </View>
              ))}
            </Card>
          ) : null;
        })}
        <Card tag="This phone">
          <View className="flex-row items-center gap-2" style={{ minHeight: 56 }}>
            <AppText weight="medium" className="flex-1">Dark mode</AppText>
            <ThemeSwitch />
          </View>
          <Divider />
          <ListRow icon="translate" title={lang === 'en' ? 'हिंदी में देखें' : 'Switch to English'} onPress={() => setLang(lang === 'en' ? 'hi' : 'en')} testID="lang" />
          <Divider />
          <ListRow icon="school-outline" title="Show the first-time tips again" onPress={() => { if (me) void replayTours(me.user.uid).then(() => { toast({ message: 'Tips will show again on every page' }); router.back(); }); }} />
          {isDemo ? null : <><Divider /><ListRow icon="domain-plus" title="Join another property" onPress={() => go('/join')} /></>}
        </Card>
        <Card>
          {isDemo ? (
            <>
              <ListRow icon="account-switch-outline" title="Switch job" subtitle="See the app as someone else" onPress={leave} testID="switch-job" />
              <Divider />
              <ListRow icon="restart" title={resetting ? 'Starting again…' : 'Start the demo again'} subtitle="Puts all the made-up data back" onPress={() => void again()} testID="demo-again" />
            </>
          ) : <ListRow icon="logout" iconBg={color.dangerSoft} iconColor={color.danger} title="Sign out" onPress={leave} testID="sign-out" />}
        </Card>
      </ScrollView>
    </View>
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
      <Card className="mt-2" tag="Shared phone" title={who ? `Now using: ${who.name}` : 'Who is using this phone?'} right={who ? <BigButton compact variant="soft" label="Done" onPress={() => { setStaffPin(null); setWho(null); }} /> : undefined}>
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
