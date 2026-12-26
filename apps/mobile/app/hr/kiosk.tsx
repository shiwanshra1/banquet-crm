import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useKeepAwake } from 'expo-keep-awake';
import { AppText, Card, ErrorBanner, Icon, Pending, QrCode, RollingNumber, Scanner, Screen, Segmented, SwitchRow } from '@/components';
import { color, useTheme } from '@/theme';
import { api, ApiFail } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { hhmm } from '@/lib/labels3';
import { invalidate } from '@/lib/store';

/** The phone at the entrance. Either staff scan or type the code on it, or it scans the QR card each person carries. */
export default function Kiosk() {
  // The phone lies at the entrance untouched, so its screen must not switch off.
  useKeepAwake();
  const [tab, setTab] = useState<'code' | 'scan'>('code');
  return (
    <Screen title="Attendance" subtitle="Keep this screen open at the entrance">
      <Segmented options={[{ value: 'code', label: 'Show code', icon: 'qrcode' }, { value: 'scan', label: 'Scan staff QR', icon: 'qrcode-scan' }]} value={tab} onChange={setTab} />
      {tab === 'code' ? <CodeTab /> : <ScanTab />}
    </Screen>
  );
}

/** The code changes every 2 minutes so it cannot be shared from home. */
function CodeTab() {
  const [k, setK] = useState<{ code: string; expiresAt: string } | null>(null);
  const [left, setLeft] = useState(0);
  const [err, setErr] = useState<ApiFail | null>(null);
  const [again, setAgain] = useState(0);
  useEffect(() => {
    let alive = true;
    const load = () =>
      api.get<{ code: string; expiresAt: string }>('/v1/hr/kiosk').then(
        (r) => alive && (setK(r), setErr(null)),
        (e: unknown) => alive && setErr(e instanceof ApiFail ? e : new ApiFail(0, 'error', 'Could not get a code.')),
      );
    void load();
    const t = setInterval(() => {
      setK((cur) => {
        const ms = cur ? Date.parse(cur.expiresAt) - Date.now() : 0;
        setLeft(Math.max(0, Math.round(ms / 1000)));
        if (ms <= 1000) void load();
        return cur;
      });
    }, 1000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [again]);
  return (
    <>
      <ErrorBanner error={k ? err : null} onRetry={() => setAgain((n) => n + 1)} />
      {!k ? <Pending error={err} onRetry={() => setAgain((n) => n + 1)} shape={['hero']} /> : (
        <Card quiet>
          <View className="items-center gap-4 py-4">
            <QrCode value={`AFC.${k.code}`} label="Attendance QR code" size={220} />
            <RollingNumber value={`${k.code.slice(0, 3)} ${k.code.slice(3)}`} variant="display" weight="bold" lineHeight={52} style={{ fontSize: 46, letterSpacing: 6 }} />
            <View className="h-2 w-48 overflow-hidden rounded-chip bg-primary-soft">
              <View className="h-2 rounded-chip bg-primary-fill" style={{ width: `${Math.min(100, (left / 120) * 100)}%` }} />
            </View>
            <AppText variant="caption" tone="muted">New code in {left} s</AppText>
          </View>
        </Card>
      )}
      <AppText variant="caption" tone="muted" className="text-center">Staff open Home, tap Check in, then scan or type this.</AppText>
    </>
  );
}

type Seen = { id: number; ok: boolean; text: string; at: string };
function ScanTab() {
  useTheme();
  const [front, setFront] = useState(false);
  const [seen, setSeen] = useState<Seen[]>([]);
  const [busy, setBusy] = useState(false);
  const scan = async (code: string) => {
    if (busy) return;
    setBusy(true);
    let row: Omit<Seen, 'id'>;
    try {
      const r = await api.post<{ action: 'in' | 'out'; name: string; at: string; back?: boolean }>('/v1/hr/scan', { code });
      row = { ok: true, text: `${r.name} · ${r.action === 'out' ? 'Checked out' : r.back ? 'Back from break' : 'Checked in'}`, at: r.at };
      haptic('success');
      invalidate('/v1/hr', '/v1/command', '/v1/dashboard');
    } catch (e) {
      row = { ok: false, text: e instanceof ApiFail ? e.message : 'Something went wrong.', at: new Date().toISOString() };
      haptic('warning');
    }
    setSeen((s) => [{ ...row, id: (s[0]?.id ?? 0) + 1 }, ...s].slice(0, 8));
    setBusy(false);
  };
  return (
    <>
      <Scanner front={front} onCode={(c) => void scan(c)} />
      <SwitchRow title="Use the front camera" value={front} onChange={setFront} />
      {seen.length ? (
        <Card>
          {seen.map((s) => (
            <View key={s.id} className="flex-row items-center gap-2 py-2" style={{ minHeight: 48 }}>
              <Icon name={s.ok ? 'check-circle' : 'alert-circle-outline'} size={24} color={s.ok ? color.success : color.danger} />
              <AppText className="flex-1" weight="medium">{s.text}</AppText>
              <AppText variant="caption" tone="muted">{hhmm(s.at)}</AppText>
            </View>
          ))}
        </Card>
      ) : <AppText variant="caption" tone="muted" className="text-center">First scan checks in, the next one checks out. Print the cards from Staff.</AppText>}
    </>
  );
}
