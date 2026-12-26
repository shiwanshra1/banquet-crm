import { Linking, Share, View } from 'react-native';
import { AppText, Badge, BigButton, Card, Donut, EmptyState, Pending, QrCode, Screen, StatTile } from '@/components';
import { color, useTheme } from '@/theme';
import { API_BASE } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/store';
import { ago } from '@/lib/labels3';

interface Fb { feedback: { id: string; rating: number; comment: string; phone?: string; about: string; createdAt: string }[]; average: number | null; unhappy: number }
/** 1★ to 5★, read while drawing so dark mode works. */
const starColor = (s: number) => (s >= 5 ? color.successFill : s === 4 ? color.action : s === 3 ? color.warningFill : s === 2 ? color.warning : color.dangerFill);

/** Guest feedback by QR (no app needed), and the QR menu link to print for tables. */
export default function Feedback() {
  useTheme();
  const { org } = useSession();
  const { data, error, refresh } = useApi<Fb>('/v1/hotel/feedback');
  const fbUrl = `${API_BASE}/p/${org?.id}/feedback`;
  const menuUrl = `${API_BASE}/p/${org?.id}/menu`;
  return (
    <Screen title="Guest feedback & QR">
      {!data ? <Pending error={error} onRetry={refresh} shape={['stats', 'bars', 'rows']} /> : (
        <>
          <View className="flex-row gap-2">
            <StatTile icon="star-outline" tone="peach" label="Average" value={data.average !== null ? `${data.average}★` : '—'} sub={`${data.feedback.length} reviews`} />
            <StatTile icon="emoticon-sad-outline" tone={data.unhappy ? 'danger' : 'green'} label="Unhappy (1–3★)" value={String(data.unhappy)} sub="Call them back" />
          </View>
          {data.feedback.length ? (
            <Card tag="Ratings">
              <Donut parts={[5, 4, 3, 2, 1].map((s) => ({ label: `${s}★`, value: data.feedback.filter((f) => f.rating === s).length, color: starColor(s) }))} center={data.average !== null ? `${data.average}★` : '—'} sub="average" />
            </Card>
          ) : null}
          {!data.feedback.length ? <EmptyState icon="star-outline" title="No feedback yet" body="Print the QR below for rooms and tables." /> : (
            <Card tag="Latest">
              {data.feedback.slice(0, 40).map((f) => (
                <View key={f.id} className="gap-1 py-2">
                  <View className="flex-row items-center gap-2">
                    <Badge tone={f.rating >= 4 ? 'green' : f.rating === 3 ? 'sun' : 'danger'} label={`${'★'.repeat(f.rating)}`} />
                    <AppText variant="caption" tone="muted" className="flex-1">{f.about} · {ago(f.createdAt)}</AppText>
                    {f.phone && f.rating <= 3 ? <BigButton compact variant="soft" icon="phone-outline" label="Call" onPress={() => void Linking.openURL(`tel:${f.phone}`)} /> : null}
                  </View>
                  {f.comment ? <AppText>{f.comment}</AppText> : null}
                </View>
              ))}
            </Card>
          )}
        </>
      )}
      <Card tag="Feedback QR" title="Guests scan, rate, done">
        <QrCode value={fbUrl} size={180} label="Feedback QR code" />
        <AppText variant="caption" tone="muted" className="mt-2 text-center">Happy guests are sent to your Google review page (add its link in Set up property).</AppText>
        <View className="mt-2"><BigButton compact variant="soft" icon="share-variant" label="Share link" onPress={() => void Share.share({ message: fbUrl })} /></View>
      </Card>
      <Card tag="Menu QR" title="For tables and rooms">
        <QrCode value={menuUrl} size={180} label="Menu QR code" />
        <View className="mt-2 flex-row gap-2">
          <View className="flex-1"><BigButton compact variant="soft" icon="open-in-new" label="Open" onPress={() => void Linking.openURL(menuUrl)} /></View>
          <View className="flex-1"><BigButton compact variant="soft" icon="share-variant" label="Share" onPress={() => void Share.share({ message: menuUrl })} /></View>
        </View>
      </Card>
    </Screen>
  );
}
