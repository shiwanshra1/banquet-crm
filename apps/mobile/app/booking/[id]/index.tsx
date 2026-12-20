import { useState } from 'react';
import { Linking, Share, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { todayIST } from '@atithi/shared';
import { AppText, Badge, BigButton, Card, ChipPicker, DateField, Divider, ErrorBanner, HoldToConfirm, Icon, IconTile, KeyValue, Loading, QrCode, Screen, Sheet, SlideToConfirm, StatusBadge, TextField } from '@/components';
import { color, pastel } from '@/theme';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { invalidate, useApi } from '@/lib/store';
import { dateLabel, EVENT_LABEL, formatINR, rupeesToPaise, SLOT_LABEL, timeLeft } from '@/lib/format';
import { useSubmit } from '@/lib/useSubmit';
import type { BookingDetail, MilestoneOut, PlatesInsight } from '@/lib/types';

const METHODS = [
  { value: 'upi', label: 'UPI', icon: 'qrcode' },
  { value: 'cash', label: 'Cash', icon: 'cash' },
  { value: 'bank', label: 'Bank', icon: 'bank-outline' },
  { value: 'card', label: 'Card', icon: 'credit-card-outline' },
  { value: 'cheque', label: 'Cheque', icon: 'checkbook' },
] as const;

/** One booking: status, money (milestones + UPI QR + record payment), guests, kitchen sheet, cancel. */
export default function BookingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { can } = useSession();
  const { data, error, loading, refresh } = useApi<BookingDetail>(`/v1/bookings/${id}`);
  const { run, busy } = useSubmit();
  const [qr, setQr] = useState<MilestoneOut | null>(null);
  const [pay, setPay] = useState<MilestoneOut | 'any' | null>(null);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<(typeof METHODS)[number]['value']>('upi');
  const [ref, setRef] = useState('');
  const [paidOn, setPaidOn] = useState(todayIST());
  const [confirmed, setConfirmed] = useState(false);
  const b = data?.booking;
  const upcoming = b && (b.status === 'hold' || b.status === 'confirmed');
  const { data: plates } = useApi<PlatesInsight>(upcoming ? `/v1/insights/plates/${id}` : null);
  const crm = can('crm.manage');
  const money = can('money.view');
  const after = () => invalidate(`/v1/bookings`, '/v1/dashboard', '/v1/leads', '/v1/inventory');

  const confirm = async () => {
    const ok = await run(() => api.patch(`/v1/bookings/${id}`, { status: 'confirmed' }), 'Booking confirmed');
    if (ok) {
      setConfirmed(true);
      after();
    } else throw new Error('refused');
  };
  const cancel = async () => {
    const ok = await run(() => api.patch(`/v1/bookings/${id}`, { status: 'cancelled' }), 'Booking cancelled — the date is free again');
    if (ok) after();
  };
  const [doneOpen, setDoneOpen] = useState(false);
  const [actual, setActual] = useState('');
  const complete = async () => {
    const n = Number(actual);
    const ok = await run(() => api.patch(`/v1/bookings/${id}`, { status: 'completed', ...(n > 0 ? { actualGuests: Math.round(n) } : {}) }), 'Marked as done');
    if (ok) {
      setDoneOpen(false);
      after();
    }
  };
  const openPay = (m: MilestoneOut | 'any') => {
    setPay(m);
    setAmount(m === 'any' ? '' : String(Math.max(0, m.duePaise - m.paidPaise) / 100));
    setRef('');
    setPaidOn(todayIST());
  };
  const savePay = async () => {
    const paise = rupeesToPaise(amount);
    const ok = await run(() => api.post(`/v1/bookings/${id}/payments`, { milestoneId: pay && pay !== 'any' ? pay.id : undefined, amountPaise: paise ?? 0, method, reference: ref, paidOn }), 'Payment recorded');
    if (ok) {
      setPay(null);
      after();
    }
  };
  const shareReminder = (m: MilestoneOut) => {
    const left = m.duePaise - m.paidPaise;
    void Share.share({ message: `Namaste ${b?.clientName.split(' ')[0]} ji, a gentle reminder: ${m.label} of ${formatINR(left)} for ${b?.title} on ${b ? dateLabel(b.date as never, true) : ''}.${m.upi ? `\nPay by UPI: ${m.upi}` : ''}\nThank you!` });
  };

  return (
    <Screen title={b?.title ?? 'Booking'} subtitle={b ? `${dateLabel(b.date as never, true)} · ${SLOT_LABEL[b.slot]}` : undefined} onRefresh={refresh}>
      <ErrorBanner error={error} onRetry={refresh} />
      {loading && !b ? <Loading /> : null}
      {b ? (
        <>
          <Card green={b.status === 'confirmed'}>
            <View className="flex-row items-center gap-2">
              <StatusBadge status={b.status} />
              {b.status === 'hold' && b.holdExpiresAt ? <Badge tone="sun" icon="timer-outline" label={timeLeft(b.holdExpiresAt)} /> : null}
              {data.package ? <Badge tone="lavender" icon="silverware-variant" label={data.package.name} /> : null}
            </View>
            <View className="mt-3 gap-0.5">
              <KeyValue k="Hall" v={b.spaceName ?? '—'} />
              <KeyValue k="Event" v={EVENT_LABEL[b.eventType] ?? b.eventType} />
              <KeyValue k="Guests" v={b.actualGuests ? `${b.actualGuests} (booked ${b.guests})` : String(b.guests)} />
              <KeyValue k="Client" v={b.clientName} />
              {crm ? <AppText variant="caption" weight="bold" tone="primary" onPress={() => router.push(`/customer/${b.clientPhone}`)}>Guest history →</AppText> : null}
            </View>
            <View className="mt-3 flex-row gap-3">
              <View className="flex-1"><BigButton compact variant="soft" icon="phone-outline" label="Call" onPress={() => void Linking.openURL(`tel:${b.clientPhone}`)} /></View>
              <View className="flex-1"><BigButton compact variant="soft" icon="whatsapp" label="WhatsApp" onPress={() => void Linking.openURL(`https://wa.me/91${b.clientPhone}`)} /></View>
            </View>
          </Card>

          {plates ? (
            <Card tag="Plates to cook (prediction)" title={`${plates.plates} plates`} right={<Badge tone="lavender" icon="chart-bell-curve" label={`~${plates.expectedGuests} expected`} />}>
              {plates.reasons.map((r) => <AppText key={r} variant="caption" tone="muted">• {r}</AppText>)}
              <AppText variant="caption" tone="subtle" className="mt-1">Gets better as you record actual guests after each event.</AppText>
            </Card>
          ) : null}

          {crm && b.status === 'hold' ? <SlideToConfirm label="Slide to confirm booking" onConfirm={confirm} done={confirmed} testID="confirm" /> : null}

          <View className="flex-row gap-3">
            <IconTile icon="account-group-outline" label={`Guests ${data.guestSummary.total ? `(${data.guestSummary.total})` : ''}`} onPress={() => router.push(`/booking/${id}/guests`)} />
            <IconTile icon="clipboard-text-outline" label="Kitchen sheet" onPress={() => router.push(`/booking/${id}/beo`)} />
            {can('inventory.view') ? <IconTile icon="scale-balance" label="Used vs plan" onPress={() => router.push(`/stock/variance/${id}`)} /> : null}
          </View>

          {money && b.quote ? (
            <Card tag="Payments" title={data.balance?.due ? `${formatINR(data.balance.due)} due` : 'Fully paid'} right={data.balance?.due ? undefined : <Icon name="check-decagram" size={26} color={color.success} />}>
              <View className="mb-2 h-3 overflow-hidden rounded-chip bg-primary-soft">
                <View className="h-3 rounded-chip bg-success-fill" style={{ width: `${Math.min(100, ((data.balance?.paid ?? 0) / Math.max(1, b.quote.total)) * 100)}%` }} />
              </View>
              <AppText variant="caption" tone="muted">
                {formatINR(data.balance?.paid ?? 0)} paid of {formatINR(b.quote.total)} (incl. GST {formatINR(b.quote.gst.total)})
              </AppText>
              {data.milestones.map((m) => {
                const left = m.duePaise - m.paidPaise;
                const late = left > 0 && m.dueDate && m.dueDate < todayIST();
                return (
                  <View key={m.id} className="gap-2 border-t border-border py-3">
                    <View className="flex-row items-center gap-2">
                      <Icon name={left <= 0 ? 'check-circle' : late ? 'alert-circle' : 'circle-outline'} size={22} color={left <= 0 ? color.success : late ? color.danger : color.inkSubtle} />
                      <View className="flex-1">
                        <AppText weight="medium">{m.label}</AppText>
                        <AppText variant="caption" tone={late ? 'danger' : 'muted'}>
                          {formatINR(m.duePaise)}
                          {m.dueDate ? ` · due ${dateLabel(m.dueDate as never)}` : ''}
                          {m.paidPaise && left > 0 ? ` · ${formatINR(m.paidPaise)} paid` : ''}
                        </AppText>
                      </View>
                    </View>
                    {left > 0 && b.status !== 'cancelled' ? (
                      <View className="flex-row gap-2">
                        {m.upi ? <View className="flex-1"><BigButton compact variant="soft" icon="qrcode" label="Show QR" onPress={() => setQr(m)} /></View> : null}
                        <View className="flex-1"><BigButton compact variant="soft" icon="cash-plus" label="Record" onPress={() => openPay(m)} /></View>
                        <View className="flex-1"><BigButton compact variant="soft" icon="share-variant" label="Remind" onPress={() => shareReminder(m)} /></View>
                      </View>
                    ) : null}
                  </View>
                );
              })}
              {data.payments.length ? (
                <>
                  <Divider />
                  <AppText variant="label" weight="bold" className="pt-2">Received</AppText>
                  {data.payments.map((p) => (
                    <KeyValue key={p.id} k={`${dateLabel(p.paidOn as never)} · ${p.method.toUpperCase()}${p.reference ? ` · ${p.reference}` : ''}`} v={formatINR(p.amountPaise)} tone="success" />
                  ))}
                </>
              ) : null}
              {!data.milestones.some((m) => m.upi) && data.balance?.due ? (
                <AppText variant="caption" tone="muted" className="pt-2">Add your UPI ID in Settings to show a payment QR.</AppText>
              ) : null}
            </Card>
          ) : null}

          {b.notes ? (
            <Card title="Notes">
              <AppText tone="muted">{b.notes}</AppText>
            </Card>
          ) : null}

          {crm && b.status === 'confirmed' && b.date <= todayIST() ? <BigButton variant="success" icon="flag-checkered" label="Mark event as done" onPress={() => { setActual(String(b.guests)); setDoneOpen(true); }} /> : null}
          {crm && (b.status === 'hold' || b.status === 'confirmed') ? (
            <View className="gap-2 pt-4">
              <HoldToConfirm label="Hold to cancel booking" holdLabel="Keep holding… frees the date" icon="calendar-remove" onConfirm={cancel} testID="cancel" />
              <AppText variant="caption" tone="muted" className="text-center">Payments stay recorded. The slot becomes free for others.</AppText>
            </View>
          ) : null}
        </>
      ) : null}

      <Sheet visible={doneOpen} onClose={() => setDoneOpen(false)} title="How many guests came?">
        <AppText tone="muted">Plates actually served. This teaches the app how many to cook next time.</AppText>
        <TextField label="Actual guests" value={actual} onChangeText={setActual} keyboardType="number-pad" autoFocus />
        <BigButton variant="success" icon="flag-checkered" label="Save & mark done" onPress={complete} loading={busy} />
      </Sheet>

      <Sheet visible={!!qr} onClose={() => setQr(null)} title="Scan to pay">
        {qr?.upi ? (
          <View className="items-center gap-3 pb-2">
            <QrCode value={qr.upi} label={`UPI QR for ${formatINR(qr.duePaise - qr.paidPaise)}`} size={240} />
            <AppText variant="headline" weight="bold">{formatINR(qr.duePaise - qr.paidPaise)}</AppText>
            <AppText tone="muted" className="text-center">{qr.label} · any UPI app (GPay, PhonePe, Paytm). Money goes straight to your bank — no fees.</AppText>
            <BigButton variant="secondary" icon="share-variant" label="Send payment link" onPress={() => void Share.share({ message: qr.upi! })} />
            <BigButton icon="cash-check" label="I received it — record" onPress={() => { const m = qr; setQr(null); openPay(m); }} />
          </View>
        ) : null}
      </Sheet>

      <Sheet visible={!!pay} onClose={() => setPay(null)} title={pay && pay !== 'any' ? `Record: ${pay.label}` : 'Record payment'}>
        <TextField label="Amount" prefix="₹" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" autoFocus />
        <ChipPicker label="Paid by" options={METHODS} value={method} onChange={setMethod} />
        <TextField label="Reference (UPI ref / cheque no.)" value={ref} onChangeText={setRef} />
        <DateField label="Paid on" value={paidOn} onChange={setPaidOn} allowPast />
        <BigButton icon="content-save-outline" label="Save payment" onPress={savePay} loading={busy} disabled={!rupeesToPaise(amount)} disabledReason="Enter the amount received" />
      </Sheet>
      {money && b && b.status !== 'cancelled' && data && !data.milestones.length ? <BigButton variant="secondary" icon="cash-plus" label="Record a payment" onPress={() => openPay('any')} /> : null}
      <View style={{ height: 8, backgroundColor: pastel.bg }} />
    </Screen>
  );
}
