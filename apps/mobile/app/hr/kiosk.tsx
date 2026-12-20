import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { AppText, Card, Loading, RollingNumber, Screen } from '@/components';
import { api } from '@/lib/api';

/** Manager's phone on the counter: the code changes every 2 minutes so it cannot be shared from home. */
export default function Kiosk() {
  const [k, setK] = useState<{ code: string; expiresAt: string } | null>(null);
  const [left, setLeft] = useState(0);
  const [err, setErr] = useState<string>();
  useEffect(() => {
    let alive = true;
    const load = () =>
      api.get<{ code: string; expiresAt: string }>('/v1/hr/kiosk').then(
        (r) => alive && (setK(r), setErr(undefined)),
        (e: Error) => alive && setErr(e.message),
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
  }, []);
  return (
    <Screen title="Attendance code" subtitle="Keep this screen open at the entrance">
      {err ? <AppText tone="danger">{err}</AppText> : null}
      {!k ? <Loading /> : (
        <Card green>
          <View className="items-center gap-3 py-8">
            <AppText variant="tag" tone="muted" caps>Type this on your phone</AppText>
            <RollingNumber value={`${k.code.slice(0, 3)} ${k.code.slice(3)}`} variant="display" weight="bold" lineHeight={52} style={{ fontSize: 46, letterSpacing: 6 }} />
            <View className="h-2 w-48 overflow-hidden rounded-chip bg-primary-soft">
              <View className="h-2 rounded-chip bg-primary" style={{ width: `${Math.min(100, (left / 120) * 100)}%` }} />
            </View>
            <AppText variant="caption" tone="muted">New code in {left} s</AppText>
          </View>
        </Card>
      )}
      <AppText variant="caption" tone="muted" className="text-center">Staff: Home → Check in. First time today checks in, the next time checks out.</AppText>
    </Screen>
  );
}
