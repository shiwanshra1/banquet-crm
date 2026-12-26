import { useMemo, useState } from 'react';
import { ScrollView, Share, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { AppText, Badge, BigButton, Card, ChipPicker, Divider, HoldToConfirm, Icon, KeyValue, Pending, PressScale, QrCode, Screen, Segmented, Sheet, SlideToConfirm, SwitchRow, TextField, useToast } from '@/components';
import { color, useTheme } from '@/theme';
import { api, ApiFail } from '@/lib/api';
import { useSession } from '@/lib/session';
import { haptic } from '@/lib/haptics';
import { invalidate, useApi } from '@/lib/store';
import { formatINR, many, rupeesToPaise } from '@/lib/format';
import { useSubmit } from '@/lib/useSubmit';
import type { CafeTable, MenuItemOut, OrderOut } from '@/lib/types';

const dietDot = (d: string) => (d === 'non_veg' ? color.danger : d === 'jain' ? color.warning : color.success);
const REASONS = ['Guest changed mind', 'Wrong dish', 'Took too long', 'Out of stock'];

/**
 * One order: tap dishes to add them to a draft, "Send to kitchen" saves them and shares the KOT,
 * then Bill → QR / cash → slide to settle (stock is used automatically from recipes).
 */
/** What the manager said about the discount, so nobody has to run and ask. */
function DiscountAnswer({ ask }: { ask: NonNullable<OrderOut['discountAsk']> }) {
  useTheme();
  const said = {
    pending: { icon: 'clock-outline', tint: color.warning, title: 'Waiting for the manager', body: 'You can take more orders. Settle after the answer.' },
    approved: { icon: 'check-circle-outline', tint: color.success, title: 'Discount approved', body: 'It is filled in on the bill.' },
    rejected: { icon: 'close-circle-outline', tint: color.danger, title: 'Discount not approved', body: 'Give up to the usual limit, or ask again with a reason.' },
  } as const;
  const s = said[ask.status];
  return (
    <Card quiet>
      <View className="flex-row items-center gap-2">
        <Icon name={s.icon} size={24} color={s.tint} />
        <View className="flex-1">
          <AppText weight="bold">{s.title}</AppText>
          <AppText variant="caption" tone="muted">{s.body}</AppText>
          {ask.note ? <AppText variant="caption">“{ask.note}”</AppText> : null}
        </View>
        <AppText weight="bold" tabular>{formatINR(ask.amountPaise)}</AppText>
      </View>
    </Card>
  );
}

export default function Order() {
  useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const path = `/v1/cafe/orders/${id}`;
  const { data, error, refresh } = useApi<{ order: OrderOut }>(path);
  const { data: mn } = useApi<{ menu: MenuItemOut[] }>('/v1/cafe/menu');
  const { run, busy, fields } = useSubmit();
  const toast = useToast();
  const [cat, setCat] = useState<string>('all');
  const [draft, setDraft] = useState<Record<string, number>>({});
  const [note, setNote] = useState('');
  const [bill, setBill] = useState<{ upi?: string } | null>(null);
  const [method, setMethod] = useState<'upi' | 'cash' | 'card' | 'room'>('upi');
  const [stay, setStay] = useState<string>();
  const [gone, setGone] = useState<{ id: string; name: string; reason: string } | null>(null);
  const [stop, setStop] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);
  const [ask, setAsk] = useState<string | null>(null);
  const { can, org } = useSession();
  const boss = can('approvals.manage');
  const hotel = org?.venueType === 'hotel' || org?.venueType === 'unified';
  const { data: tb } = useApi<{ tables: CafeTable[] }>(moving ? '/v1/cafe/tables' : null);
  const { data: ih } = useApi<{ stays: { id: string; room: string; guest: string }[] }>(bill && method === 'room' ? '/v1/cafe/in-house' : null);
  const [discount, setDiscount] = useState('');
  const [phone, setPhone] = useState('');
  const [paid, setPaid] = useState(false);
  const [parts, setParts] = useState<{ cash: string; upi: string; card: string } | null>(null);
  const [people, setPeople] = useState(1);
  const o = data?.order;
  const off = Math.min(rupeesToPaise(discount) ?? 0, o?.subtotalPaise ?? 0);
  const menu = (mn?.menu ?? []).filter((m) => m.active);
  const cats = useMemo(() => ['all', ...new Set(menu.map((m) => m.category))], [menu]);
  const shown = menu.filter((m) => cat === 'all' || m.category === cat);
  const draftCount = Object.values(draft).reduce((s, n) => s + n, 0);
  const draftTotal = Object.entries(draft).reduce((s, [mid, n]) => s + n * (menu.find((m) => m.id === mid)?.pricePaise ?? 0), 0);
  const after = () => invalidate('/v1/cafe');

  const send = async () => {
    const lines = Object.entries(draft).filter(([, n]) => n > 0).map(([menuItemId, qty], i) => ({ menuItemId, qty, note: i === 0 ? note : '' }));
    if (lines.length) {
      const ok = await run(() => api.post(`${path}/lines`, { lines }));
      if (!ok) return;
    }
    const k = await run(() => api.post<{ slip: string }>(`${path}/kot`), 'Sent to kitchen');
    setDraft({});
    setNote('');
    after();
    if (k) void Share.share({ message: k.slip });
  };
  const removeLine = async (lineId: string, reason = '') => {
    if (await run(() => api.del(`${path}/lines/${lineId}${reason ? `?reason=${encodeURIComponent(reason)}` : ''}`), 'Dish removed')) {
      after();
      setGone(null);
    }
  };
  const move = async (tableId: string) => {
    if (await run(() => api.post(`${path}/move`, { tableId }), 'Moved to the new table')) {
      after();
      setMoving(false);
    }
  };
  const askDiscount = async () => {
    if (await run(() => api.post(`${path}/discount-request`, { discountPaise: off, reason: ask }), 'Sent to the manager. Settle after the OK.')) {
      setAsk(null);
      after();
    }
  };
  const openBill = async () => {
    const r = await run(() => api.get<{ upi?: string; order: OrderOut }>(`${path}/bill`));
    if (!r) return;
    // The manager may have answered since this page was opened: show it, and put an approved discount on the bill.
    void refresh();
    const answer = r.order.discountAsk;
    if (answer?.status === 'approved' && !discount) setDiscount(String(answer.amountPaise / 100));
    setBill(r);
  };
  const net = (o?.subtotalPaise ?? 0) - off;
  const gst = Math.round((net * (o?.gstPercent ?? 0)) / 100);
  const pay = async () => {
    // `expectedSubtotalPaise` stops a bill that grew on another phone from being settled at the old total.
    const seen = { discountPaise: off, expectedSubtotalPaise: o?.subtotalPaise };
    if (method === 'room' && !stay) {
      toast({ message: 'Pick the guest first.', tone: 'error' });
      throw new Error('refused');
    }
    const split = method !== 'room' && parts ? (['cash', 'upi', 'card'] as const).map((m) => ({ method: m, amountPaise: rupeesToPaise(parts[m]) ?? 0 })).filter((x) => x.amountPaise > 0) : undefined;
    if (split && (split.length < 2 || split.reduce((s, x) => s + x.amountPaise, 0) !== net + gst)) {
      toast({ message: `The parts must add up to ${formatINR(net + gst)}.`, tone: 'error' });
      throw new Error('refused');
    }
    try {
      await (method === 'room' ? api.post(`${path}/to-room`, { ...seen, stayId: stay }) : api.post(`${path}/pay`, { ...seen, method, split, guestPhone: phone.replace(/\D/g, '').slice(-10) || undefined }));
      toast({ message: method === 'room' ? 'Added to the room bill' : 'Bill settled' });
    } catch (e) {
      const f = e instanceof ApiFail ? e : null;
      if (f?.code === 'bill_changed') after();
      if (f?.code === 'needs_approval') setAsk('');
      toast({ message: f?.message ?? 'Could not settle the bill.', tone: 'error' });
      throw e;
    }
    setPaid(true);
    after();
    invalidate('/v1/inventory', '/v1/dashboard');
    setTimeout(() => router.back(), 800);
  };
  const cancel = async (reason = '') => {
    const ok = await run(() => api.post(`${path}/cancel`, { reason }), 'Order cancelled');
    if (ok) {
      after();
      router.back();
    }
  };

  if (!o) return <Screen title="Order"><Pending error={error} onRetry={refresh} shape={['rows', 'chips', 'places', 'places']} /></Screen>;
  const closed = o.status !== 'open';
  const total = o.subtotalPaise + draftTotal;
  const cooked = o.lines.some((l) => l.kot !== 'new');
  return (
    <Screen
      title={o.tableName ? `Table ${o.tableName}` : o.guestName || 'Takeaway'}
      subtitle={closed ? `${o.status} · ${formatINR(o.totalPaise)}` : `${many(o.lines.length, 'item')} · ${formatINR(total)} before GST`}
      footer={
        closed ? undefined : (
          <View className="flex-row gap-2">
            <View className="flex-1"><BigButton icon="chef-hat" label={draftCount ? `Send ${draftCount}` : 'Send to kitchen'} onPress={send} loading={busy} disabled={!draftCount && !o.lines.some((l) => l.kot === 'new')} disabledReason="Add a dish first" /></View>
            <View className="flex-1"><BigButton variant="secondary" icon="receipt" label="Bill" onPress={openBill} disabled={!o.lines.length || draftCount > 0} disabledReason={draftCount ? 'Send the new dishes first' : 'Nothing to bill yet'} /></View>
          </View>
        )
      }
    >
      {!closed && o.discountAsk ? <DiscountAnswer ask={o.discountAsk} /> : null}
      {o.lines.length ? (
        <Card title="On the table">
          {o.lines.map((l) => (
            <View key={l.id} className="flex-row items-center gap-2 py-2">
              <View className="h-2.5 w-2.5 rounded-chip" style={{ backgroundColor: dietDot(l.diet) }} />
              <AppText className="flex-1">{l.qty} × {l.name}{l.note ? ` (${l.note})` : ''}</AppText>
              {l.kot === 'new' ? <Badge tone="peach" label="Not sent" /> : l.kot === 'sent' ? <Badge tone="blue" label="Cooking" /> : <Badge tone="green" label="Served" />}
              <AppText weight="medium" tabular>{formatINR(l.qty * l.pricePaise)}</AppText>
              {!closed && (l.kot === 'new' || boss) ? (
                <PressScale onPress={() => (l.kot === 'new' ? void removeLine(l.id) : setGone({ id: l.id, name: l.name, reason: '' }))} accessibilityRole="button" accessibilityLabel={`Remove ${l.name}`} className="h-12 w-12 items-center justify-center">
                  <Icon name="close" size={18} color={color.inkMuted} />
                </PressScale>
              ) : null}
            </View>
          ))}
        </Card>
      ) : null}
      {!closed ? (
        <>
          {cats.length > 2 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              <Segmented options={cats.map((c) => ({ value: c, label: c === 'all' ? 'All' : c[0]!.toUpperCase() + c.slice(1) }))} value={cat} onChange={setCat} />
            </ScrollView>
          ) : null}
          <View className="flex-row flex-wrap gap-2">
            {shown.map((m) => {
              const n = draft[m.id] ?? 0;
              return (
                <PressScale
                  key={m.id}
                  tick
                  onPress={() => {
                    haptic('tick');
                    setDraft({ ...draft, [m.id]: n + 1 });
                  }}
                  onLongPress={() => n && setDraft({ ...draft, [m.id]: n - 1 })}
                  accessibilityRole="button"
                  accessibilityLabel={`${m.name}, ${n} added. Long press to remove one.`}
                  className={`gap-1 rounded-card border p-4 ${n ? 'border-primary bg-primary-soft' : 'border-border bg-surface'}`}
                  style={{ width: '47.5%', minHeight: 84 }}
                >
                  <View className="flex-row items-center gap-2">
                    <View className="h-2.5 w-2.5 rounded-chip" style={{ backgroundColor: dietDot(m.diet) }} />
                    <AppText weight="bold" className="flex-1" numberOfLines={2}>{m.name}</AppText>
                  </View>
                  <View className="flex-row items-center">
                    <AppText variant="label" tone="muted" className="flex-1">{formatINR(m.pricePaise)}</AppText>
                    {n ? <View className="rounded-chip bg-primary-fill px-2 py-1"><AppText variant="label" weight="bold" tone="inverse">{n}</AppText></View> : null}
                  </View>
                </PressScale>
              );
            })}
          </View>
          {!menu.length ? <AppText tone="muted">No dishes yet — the owner can add them in Cafe menu & tables.</AppText> : null}
          {draftCount ? (
            <>
              <AppText variant="caption" tone="muted">Tap a dish to add, long-press to remove one.</AppText>
              <TextField label="Note for kitchen" value={note} onChangeText={setNote} placeholder="Less spicy, no onion…" />
            </>
          ) : null}
          <View className="pt-4">
            {o.tableId ? <View className="mb-2"><BigButton variant="secondary" icon="swap-horizontal" label="Move to another table" onPress={() => setMoving(true)} testID="move-table" /></View> : null}
            {!cooked ? <HoldToConfirm label="Hold to cancel order" holdLabel="Keep holding…" icon="close-circle-outline" onConfirm={() => void cancel()} />
            : boss ? <BigButton variant="danger" icon="close-circle-outline" label="Cancel order" onPress={() => setStop('')} />
            : <AppText variant="caption" tone="muted" className="text-center">The kitchen has this order. Only a manager can cancel it.</AppText>}
          </View>
        </>
      ) : null}
      <Sheet visible={!!bill} onClose={() => setBill(null)} title="Bill">
        <KeyValue k="Items" v={formatINR(o.subtotalPaise)} />
        {off ? <KeyValue k="Discount" v={`− ${formatINR(off)}`} /> : null}
        <KeyValue k={`GST ${o.gstPercent}%`} v={formatINR(gst)} />
        <Divider />
        <KeyValue k="To pay" v={formatINR(net + gst)} bold />
        <ChipPicker options={[{ value: 'upi', label: 'UPI', icon: 'qrcode' }, { value: 'cash', label: 'Cash', icon: 'cash' }, { value: 'card', label: 'Card', icon: 'credit-card-outline' }, ...(hotel ? [{ value: 'room' as const, label: 'Room bill', icon: 'bed-outline' as const }] : [])]} value={method} onChange={setMethod} />
        {method !== 'room' ? (
          <View className="flex-row items-center gap-2">
            <AppText className="flex-1">{people > 1 ? `${formatINR(Math.ceil((net + gst) / people / 100) * 100)} each for ${people}` : 'Split between friends'}</AppText>
            <PressScale onPress={() => setPeople(Math.max(1, people - 1))} accessibilityRole="button" accessibilityLabel="One person less" className="h-12 w-12 items-center justify-center rounded-chip bg-primary-soft"><Icon name="minus" size={22} color={color.primary} /></PressScale>
            <AppText weight="bold" style={{ minWidth: 24, textAlign: 'center' }}>{people}</AppText>
            <PressScale onPress={() => setPeople(Math.min(50, people + 1))} accessibilityRole="button" accessibilityLabel="One person more" className="h-12 w-12 items-center justify-center rounded-chip bg-primary-soft"><Icon name="plus" size={22} color={color.primary} /></PressScale>
          </View>
        ) : null}
        {method !== 'room' ? <SwitchRow title="Part cash, part UPI" value={!!parts} onChange={(v) => setParts(v ? { cash: '', upi: '', card: '' } : null)} /> : null}
        {method !== 'room' && parts ? (
          <View className="flex-row gap-2">
            {(['cash', 'upi', 'card'] as const).map((m) => <View key={m} className="flex-1"><TextField label={m === 'upi' ? 'UPI' : m === 'cash' ? 'Cash' : 'Card'} prefix="₹" value={parts[m]} onChangeText={(v) => setParts({ ...parts, [m]: v })} keyboardType="decimal-pad" /></View>)}
          </View>
        ) : null}
        {method === 'upi' && !parts && bill?.upi && !off ? <QrCode value={bill.upi} label="UPI QR for this bill" size={200} /> : null}
        {method === 'upi' && !bill?.upi ? <AppText variant="caption" tone="muted">Add your UPI ID in Settings to show a QR here.</AppText> : null}
        <View className="flex-row gap-2">
          <View className="flex-1"><TextField label="Discount" prefix="₹" value={discount} onChangeText={setDiscount} keyboardType="decimal-pad" /></View>
          <View className="flex-1"><TextField label="Guest mobile (optional)" value={phone} onChangeText={setPhone} keyboardType="phone-pad" /></View>
        </View>
        {method === 'room' ? (ih && !ih.stays.length ? <AppText tone="muted">No guest is checked in right now.</AppText> : <ChipPicker label="Which guest" icon="bed-outline" options={(ih?.stays ?? []).map((s) => ({ value: s.id, label: `${s.room} · ${s.guest}` }))} value={stay} onChange={setStay} />) : null}
        {ask !== null ? (
          <Card quiet title="Ask the manager for this discount">
            <TextField label="Why" value={ask} onChangeText={setAsk} placeholder="Regular guest, food was late…" error={fields.reason} />
            <View className="mt-2"><BigButton compact icon="send-outline" label="Send request" onPress={askDiscount} loading={busy} disabled={ask.trim().length < 2} disabledReason="Say why" /></View>
          </Card>
        ) : o.discountAsk ? <DiscountAnswer ask={o.discountAsk} /> : null}
        <SlideToConfirm label={method === 'room' ? 'Slide to add to room' : 'Slide when paid'} onConfirm={pay} done={paid} testID="settle" />
      </Sheet>
      <Sheet visible={moving} onClose={() => setMoving(false)} title="Move to which table?">
        {tb ? (
          <ChipPicker icon="table-chair" options={tb.tables.filter((t) => !t.order).map((t) => ({ value: t.id, label: t.name }))} value={undefined} onChange={(v) => void move(v)} />
        ) : <Pending error={null} onRetry={() => undefined} shape={['chips']} />}
        {tb && !tb.tables.some((t) => !t.order) ? <AppText tone="muted">Every table is busy.</AppText> : null}
      </Sheet>
      <Sheet visible={!!gone} onClose={() => setGone(null)} title={gone ? `Remove ${gone.name}?` : ''}>
        {gone ? (
          <>
            <ChipPicker label="Why" icon="comment-question-outline" options={REASONS.map((r) => ({ value: r, label: r }))} value={gone.reason} onChange={(v) => setGone({ ...gone, reason: v })} />
            <BigButton variant="danger" icon="close-circle-outline" label="Remove dish" onPress={() => removeLine(gone.id, gone.reason)} loading={busy} disabled={!gone.reason} disabledReason="Pick a reason" />
          </>
        ) : null}
      </Sheet>
      <Sheet visible={stop !== null} onClose={() => setStop(null)} title="Why cancel this order?">
        <ChipPicker icon="comment-question-outline" options={['Guest left', ...REASONS].map((r) => ({ value: r, label: r }))} value={stop ?? ''} onChange={setStop} />
        <BigButton variant="danger" icon="close-circle-outline" label="Cancel order" onPress={() => cancel(stop ?? '')} loading={busy} disabled={!stop} disabledReason="Pick a reason" />
      </Sheet>
    </Screen>
  );
}
