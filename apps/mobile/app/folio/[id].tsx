import { useState } from 'react';
import { Share, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { FOLIO_KINDS, ID_TYPES, MEAL_PLANS } from '@atithi/shared';
import { AppText, Badge, BigButton, Card, ChipPicker, Divider, Icon, KeyValue, ListRow, Pending, PressScale, Screen, Sheet, SlideToConfirm, SwitchRow, TextField, type IconName } from '@/components';
import { color, useTheme } from '@/theme';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { invalidate, useApi } from '@/lib/store';
import { dateLabel, formatINR, rupeesToPaise } from '@/lib/format';
import { useSubmit } from '@/lib/useSubmit';
import { MEAL_LABEL, hhmm } from '@/lib/labels3';
import { printBill } from '@/lib/print';
import type { Folio } from '@/lib/types3';

const KIND_LABEL: Record<string, string> = { room: 'Room', meals: 'Meals', restaurant: 'Restaurant', cafe: 'Cafe', room_service: 'Room service', laundry: 'Laundry', minibar: 'Minibar', extra_bed: 'Extra bed', other: 'Other', discount: 'Discount' };
const ID_LABEL: Record<string, string> = { aadhaar: 'Aadhaar', passport: 'Passport', driving_licence: 'Driving licence', voter_id: 'Voter ID', pan: 'PAN', other: 'Other' };
const STORY_ICON: Record<string, IconName> = { reserved: 'calendar-plus', stay_in: 'login-variant', stay_out: 'logout-variant', stay_change: 'swap-horizontal', charge: 'plus-circle-outline', payment: 'cash', to_room: 'silverware-fork-knife', void: 'close-circle-outline', stay_cancelled: 'close-circle-outline', no_show: 'account-off-outline' };
const METHODS = [{ value: 'cash', label: 'Cash' }, { value: 'upi', label: 'UPI' }, { value: 'card', label: 'Card' }, { value: 'bank', label: 'Bank' }, { value: 'credit', label: 'Company credit' }] as const;

/** One guest's bill: everything charged to the room, payments, GST split, guest ID for the register, check-out. */
export default function FolioScreen() {
  useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { can } = useSession();
  const { data: f, error, refresh, refreshing } = useApi<Folio>(`/v1/hotel/stays/${id}/folio`);
  const { data: story } = useApi<{ events: { at: string; action: string; summary: string; by?: string }[] }>(`/v1/hotel/stays/${id}/story`);
  const { run, busy, fields } = useSubmit();
  const [charge, setCharge] = useState<{ kind: string; description: string; amount: string; gst: string } | null>(null);
  const [pay, setPay] = useState<{ amount: string; method: string; reference: string; refund?: boolean } | null>(null);
  const [gone, setGone] = useState<{ id: string; description: string; reason: string } | null>(null);
  const [guest, setGuest] = useState<{ idType?: string; idNumber: string; address: string; nationality: string; mealPlan: string; adults: string; formCDone: boolean } | null>(null);
  const [done, setDone] = useState(false);
  const after = () => invalidate(`/v1/hotel/stays/${id}`, '/v1/rooms', '/v1/command', '/v1/hotel/form-c');

  if (!f) return <Screen title="Guest bill"><Pending error={error} onRetry={refresh} shape={['tags', 'kv', 'buttons', 'list']} /></Screen>;
  const s = f.stay;
  const foreign = s.nationality && s.nationality.toLowerCase() !== 'indian';

  const addCharge = async () => {
    if (!charge) return;
    const amt = rupeesToPaise(charge.amount) ?? 0;
    if (await run(() => api.post(`/v1/hotel/stays/${id}/charges`, { kind: charge.kind, description: charge.description, amountPaise: charge.kind === 'discount' ? -Math.abs(amt) : amt, gstPercent: Number(charge.gst) || 0 }), 'Added to bill')) {
      after();
      setCharge(null);
    }
  };
  const addPay = async () => {
    if (!pay) return;
    if (await run(() => api.post(`/v1/hotel/stays/${id}/payments`, { amountPaise: rupeesToPaise(pay.amount), method: pay.method, reference: pay.reference, refund: pay.refund }), pay.refund ? 'Money given back' : 'Payment recorded')) {
      after();
      setPay(null);
    }
  };
  const saveGuest = async () => {
    if (!guest) return;
    if (await run(() => api.patch(`/v1/rooms/stays/${id}/guest`, { idType: guest.idType, idNumber: guest.idNumber || undefined, address: guest.address || undefined, nationality: guest.nationality, mealPlan: guest.mealPlan, adults: Number(guest.adults) || 1, formCDone: guest.formCDone }), 'Guest details saved')) {
      after();
      setGuest(null);
    }
  };
  const checkOut = async () => {
    const ok = await run(() => api.post(`/v1/rooms/stays/${id}/out`), 'Checked out — invoice ready');
    if (!ok) throw new Error('refused');
    setDone(true);
    after();
  };
  const voidCharge = async () => {
    if (gone && (await run(() => api.post(`/v1/hotel/charges/${gone.id}/void`, { reason: gone.reason }), 'Charge removed'))) {
      after();
      setGone(null);
    }
  };
  const shareBill = () => {
    const lines = f.lines.map((l) => `${l.description}: ${formatINR(l.amountPaise)}`).join('\n');
    const tax = f.totals.taxes.map((t) => `GST ${t.rate}% on ${formatINR(t.taxablePaise)}: CGST ${formatINR(t.cgst)} + SGST ${formatINR(t.sgst)}`).join('\n');
    void Share.share({
      message: `${f.property.legalName || f.property.name}\n${f.property.address}${f.property.gstin ? `\nGSTIN ${f.property.gstin}` : ''}\n\n${s.invoiceNo ? `Invoice ${s.invoiceNo}\n` : ''}Guest: ${s.guestName}\nRoom ${s.roomNumber} · ${dateLabel(s.checkIn, true)} → ${dateLabel(s.checkOut, true)}\n\n${lines}\n\n${tax}\nTotal: ${formatINR(f.totals.totalPaise)}\nPaid: ${formatINR(f.totals.paidPaise)}\nBalance: ${formatINR(f.totals.balancePaise)}\n\nThank you for staying with us!`,
    });
  };

  const print = () => printBill({
    property: f.property.legalName || f.property.name, lines: [f.property.address, f.property.gstin ? `GSTIN ${f.property.gstin}` : ''], title: s.invoiceNo ? `Tax invoice ${s.invoiceNo}` : 'Bill (not final)',
    info: [['Guest', s.guestName], ['Room', s.roomNumber], ['Stay', `${dateLabel(s.checkIn, true)} to ${dateLabel(s.checkOut, true)}`]],
    rows: f.lines.map((l) => [l.description, formatINR(l.amountPaise)]),
    totals: [['Before tax', formatINR(f.totals.taxablePaise)], ...f.totals.taxes.flatMap((t): [string, string][] => [[`CGST ${t.rate / 2}%`, formatINR(t.cgst)], [`SGST ${t.rate / 2}%`, formatINR(t.sgst)]]), ['Total', formatINR(f.totals.totalPaise)], ['Paid', formatINR(f.totals.paidPaise)], ['Balance', formatINR(f.totals.balancePaise)]],
  });

  return (
    <Screen title={`Room ${s.roomNumber} · ${s.guestName}`} subtitle={`${dateLabel(s.checkIn)} → ${dateLabel(s.checkOut)} · ${s.nights} night${s.nights > 1 ? 's' : ''}`} onRefresh={refresh} refreshing={refreshing}
      footer={s.status === 'in' && !done ? (
        <View className="gap-2">
          {f.totals.balancePaise > 0 ? <BigButton icon="cash-plus" label={`Take payment ${formatINR(f.totals.balancePaise)}`} onPress={() => setPay({ amount: String(f.totals.balancePaise / 100), method: 'upi', reference: '' })} /> : null}
          <SlideToConfirm label="Slide to check out" onConfirm={checkOut} done={done} />
        </View>
      ) : (
        <View className="flex-row gap-2">
          <View className="flex-1"><BigButton icon="printer-outline" label="Print bill" onPress={() => void print()} /></View>
          <View className="flex-1"><BigButton variant="secondary" icon="share-variant" label="Share bill" onPress={shareBill} /></View>
        </View>
      )}
    >
      <View className="flex-row flex-wrap gap-2">
        <Badge tone={s.status === 'in' ? 'green' : s.status === 'out' ? 'lavender' : 'blue'} label={s.status === 'in' ? 'In house' : s.status === 'out' ? 'Checked out' : s.status === 'cancelled' ? 'Cancelled' : 'Reserved'} />
        <Badge tone="blue" label={MEAL_LABEL[s.mealPlan] ?? s.mealPlan} />
        {s.accountName ? <Badge tone="lavender" label={s.accountName} /> : null}
        {s.invoiceNo ? <Badge tone="grey" label={s.invoiceNo} /> : null}
        {s.overdue ? <Badge tone="danger" label="Past check-out" /> : null}
        {s.leftOwingPaise ? <Badge tone="danger" label={`Left owing ${formatINR(s.leftOwingPaise)}`} /> : null}
        {!s.idNumber ? <Badge tone="danger" label="ID missing" /> : null}
        {foreign && !s.formCDone ? <Badge tone="danger" label="Form C due" /> : null}
      </View>

      <Card tag="Bill">
        {f.lines.map((l, i) => (
          <View key={l.id ?? `${l.kind}${i}`} className="flex-row items-center py-2">
            <View className="flex-1">
              <AppText weight="medium" numberOfLines={2}>{l.description}</AppText>
              <AppText variant="tag" tone="muted">{KIND_LABEL[l.kind] ?? l.kind} · GST {l.gstPercent}%</AppText>
            </View>
            <AppText weight="bold" tone={l.amountPaise < 0 ? 'success' : 'ink'} tabular>{formatINR(l.amountPaise)}</AppText>
            {l.id && can('approvals.manage') && s.status === 'in' ? (
              <PressScale onPress={() => setGone({ id: l.id!, description: l.description, reason: '' })} accessibilityRole="button" accessibilityLabel={`Remove ${l.description}`} className="h-12 w-12 items-center justify-center">
                <Icon name="close" size={20} color={color.inkMuted} />
              </PressScale>
            ) : null}
          </View>
        ))}
        <Divider />
        <KeyValue k="Before tax" v={formatINR(f.totals.taxablePaise)} />
        {f.totals.taxes.map((t) => <KeyValue key={t.rate} k={`GST ${t.rate}% (CGST + SGST)`} v={formatINR(t.total)} />)}
        <KeyValue k="Total" v={formatINR(f.totals.totalPaise)} bold />
        <KeyValue k="Paid" v={formatINR(f.totals.paidPaise)} tone="success" />
        <KeyValue k={f.totals.balancePaise < 0 ? 'To give back' : 'Balance'} v={formatINR(Math.abs(f.totals.balancePaise))} bold tone={f.totals.balancePaise > 0 ? 'danger' : 'success'} />
      </Card>
      {s.status === 'in' ? (
        <View className="flex-row gap-2">
          <View className="flex-1"><BigButton compact variant="soft" icon="plus" label="Add charge" onPress={() => setCharge({ kind: 'laundry', description: '', amount: '', gst: '18' })} /></View>
          <View className="flex-1"><BigButton compact variant="soft" icon="cash-plus" label="Payment" onPress={() => setPay({ amount: '', method: 'upi', reference: '' })} /></View>
        </View>
      ) : null}
      {f.payments.length ? (
        <Card tag="Payments">
          {f.payments.map((p) => <ListRow key={p.id} icon={p.amountPaise < 0 ? 'cash-refund' : 'cash-check'} iconBg={p.amountPaise < 0 ? color.warningSoft : color.successSoft} iconColor={p.amountPaise < 0 ? color.warning : color.success} title={p.amountPaise < 0 ? `Gave back ${formatINR(-p.amountPaise)}` : formatINR(p.amountPaise)} subtitle={`${p.method.toUpperCase()}${p.reference ? ` · ${p.reference}` : ''} · ${dateLabel(p.at.slice(0, 10) as never)}`} />)}
        </Card>
      ) : null}
      {can('approvals.manage') && f.totals.paidPaise > 0 && (f.totals.balancePaise < 0 || s.status === 'reserved' || s.status === 'cancelled') ? <BigButton compact variant="secondary" icon="cash-refund" label="Give money back" onPress={() => setPay({ amount: String((f.totals.balancePaise < 0 ? -f.totals.balancePaise : f.totals.paidPaise) / 100), method: 'cash', reference: '', refund: true })} /> : null}
      <Card tag="Guest register" title={s.idNumber ? `${ID_LABEL[s.idType ?? ''] ?? 'ID'} ····${s.idNumber.slice(-4)}` : 'ID not entered'} right={<BigButton compact variant="soft" icon="pencil-outline" label="Edit" onPress={() => setGuest({ idType: s.idType, idNumber: s.idNumber ?? '', address: s.address ?? '', nationality: s.nationality || 'Indian', mealPlan: s.mealPlan, adults: String(s.adults), formCDone: s.formCDone })} />}>
        <KeyValue k="Guests" v={`${s.adults} adult${s.adults > 1 ? 's' : ''}${s.children ? ` + ${s.children} child` : ''}`} />
        <KeyValue k="Nationality" v={s.nationality || 'Indian'} />
        {s.guestPhone ? <KeyValue k="Mobile" v={s.guestPhone} /> : null}
        <AppText variant="tag" tone="subtle" className="mt-1">ID numbers are typed, never photographed. Only the last 4 digits show here.</AppText>
      </Card>

      {story?.events.length ? (
        <Card tag="What happened">
          {story.events.map((e, i) => (
            <View key={i} className="flex-row gap-2 py-2">
              <Icon name={STORY_ICON[e.action] ?? 'circle-small'} size={22} color={color.primary} />
              <View className="flex-1">
                <AppText>{e.summary}</AppText>
                <AppText variant="tag" tone="muted">{`${dateLabel(new Date(Date.parse(e.at) + 330 * 60_000).toISOString().slice(0, 10) as never)}, ${hhmm(e.at)}${e.by ? ` · ${e.by}` : ''}`}</AppText>
              </View>
            </View>
          ))}
        </Card>
      ) : null}

      <Sheet visible={!!charge} onClose={() => setCharge(null)} title="Add to the bill">
        {charge ? (
          <>
            <ChipPicker options={FOLIO_KINDS.filter((k) => k !== 'discount' || can('approvals.manage')).map((k) => ({ value: k, label: KIND_LABEL[k] ?? k }))} value={charge.kind} onChange={(v) => setCharge({ ...charge, kind: v, gst: v === 'discount' ? charge.gst : ['restaurant', 'cafe', 'room_service'].includes(v) ? '5' : '18', description: charge.description || (KIND_LABEL[v] ?? '') })} scroll />
            <TextField label="Description" value={charge.description} onChangeText={(v) => setCharge({ ...charge, description: v })} error={fields.description} />
            <View className="flex-row gap-2">
              <View className="flex-1"><TextField label="Amount (before GST)" prefix="₹" value={charge.amount} onChangeText={(v) => setCharge({ ...charge, amount: v })} keyboardType="decimal-pad" error={fields.amountPaise} /></View>
              <View className="flex-1"><TextField label="GST %" value={charge.gst} onChangeText={(v) => setCharge({ ...charge, gst: v })} keyboardType="decimal-pad" /></View>
            </View>
            <BigButton icon="plus" label="Add" onPress={addCharge} loading={busy} disabled={!rupeesToPaise(charge.amount) || charge.description.trim().length < 2} disabledReason="Amount and description" />
          </>
        ) : null}
      </Sheet>
      <Sheet visible={!!pay} onClose={() => setPay(null)} title={pay?.refund ? 'Give money back' : 'Record a payment'}>
        {pay ? (
          <>
            <TextField label="Amount" prefix="₹" value={pay.amount} onChangeText={(v) => setPay({ ...pay, amount: v })} keyboardType="decimal-pad" error={fields.amountPaise} />
            <ChipPicker options={METHODS} value={pay.method} onChange={(v) => setPay({ ...pay, method: v })} scroll />
            <TextField label="Reference (UPI ref, card last 4…)" value={pay.reference} onChangeText={(v) => setPay({ ...pay, reference: v })} />
            <BigButton variant="success" icon="check" label={pay.refund ? 'Save refund' : 'Save payment'} onPress={addPay} loading={busy} disabled={!rupeesToPaise(pay.amount)} disabledReason="Enter the amount" />
          </>
        ) : null}
      </Sheet>
      <Sheet visible={!!gone} onClose={() => setGone(null)} title={gone ? `Remove ${gone.description}?` : ''}>
        {gone ? (
          <>
            <TextField label="Why" value={gone.reason} onChangeText={(v) => setGone({ ...gone, reason: v })} placeholder="Added by mistake" error={fields.reason} />
            <BigButton variant="danger" icon="close-circle-outline" label="Remove from bill" onPress={voidCharge} loading={busy} disabled={gone.reason.trim().length < 3} disabledReason="Say why, for the record" />
          </>
        ) : null}
      </Sheet>
      <Sheet visible={!!guest} onClose={() => setGuest(null)} title="Guest details">
        {guest ? (
          <>
            <ChipPicker label="ID type" options={ID_TYPES.map((t) => ({ value: t, label: ID_LABEL[t] ?? t }))} value={guest.idType} onChange={(v) => setGuest({ ...guest, idType: v })} scroll />
            <TextField label="ID number" value={guest.idNumber} onChangeText={(v) => setGuest({ ...guest, idNumber: v })} autoCapitalize="characters" />
            <TextField label="Home address" value={guest.address} onChangeText={(v) => setGuest({ ...guest, address: v })} multiline />
            <View className="flex-row gap-2">
              <View className="flex-1"><TextField label="Nationality" value={guest.nationality} onChangeText={(v) => setGuest({ ...guest, nationality: v })} /></View>
              <View className="flex-1"><TextField label="Adults" value={guest.adults} onChangeText={(v) => setGuest({ ...guest, adults: v })} keyboardType="number-pad" /></View>
            </View>
            <ChipPicker label="Meal plan" options={MEAL_PLANS.map((m) => ({ value: m, label: MEAL_LABEL[m] ?? m }))} value={guest.mealPlan} onChange={(v) => setGuest({ ...guest, mealPlan: v })} scroll />
            {guest.nationality.toLowerCase() !== 'indian' ? <SwitchRow title="Form C submitted" subtitle="Foreign guests must be reported within 24 hours" value={guest.formCDone} onChange={(v) => setGuest({ ...guest, formCDone: v })} /> : null}
            <BigButton icon="content-save-outline" label="Save" onPress={saveGuest} loading={busy} />
          </>
        ) : null}
      </Sheet>
    </Screen>
  );
}
