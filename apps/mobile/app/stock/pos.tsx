import { useState } from 'react';
import { Linking, View } from 'react-native';
import { AppText, Badge, BigButton, Card, ChipPicker, EmptyState, KeyValue, Pending, Screen, Segmented, Sheet, TextField } from '@/components';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { invalidate, useApi } from '@/lib/store';
import { dateLabel, formatINR, many, qty, rupeesToPaise, UNIT_LABEL } from '@/lib/format';
import { useSubmit } from '@/lib/useSubmit';
import type { PoOut, StockRow, Vendor } from '@/lib/types';

const STATUS = { draft: { tone: 'grey', label: 'Draft' }, sent: { tone: 'blue', label: 'Sent' }, received: { tone: 'green', label: 'Received' }, cancelled: { tone: 'danger', label: 'Cancelled' } } as const;

/** Purchase orders: build from "to buy", send to the supplier on WhatsApp, receive into stock in one tap. */
export default function Pos() {
  const { can } = useSession();
  const manage = can('inventory.manage');
  const { data } = useApi<{ pos: PoOut[] }>('/v1/inventory/pos');
  const { data: vd, error, refresh } = useApi<{ vendors: Vendor[] }>('/v1/inventory/vendors');
  const { data: it } = useApi<{ items: StockRow[] }>('/v1/inventory/items?days=7');
  const { run, busy } = useSubmit();
  const [tab, setTab] = useState<'orders' | 'vendors'>('orders');
  const [newPo, setNewPo] = useState<{ vendorId?: string; lines: Record<string, { qty: string; cost: string }> } | null>(null);
  const [newVendor, setNewVendor] = useState<{ name: string; phone: string } | null>(null);
  const [pay, setPay] = useState<{ po: PoOut; amount: string; method: 'cash' | 'upi' | 'bank' | 'card' } | null>(null);
  const savePay = async () => {
    if (pay && (await run(() => api.post(`/v1/inventory/pos/${pay.po.id}/paid`, { amountPaise: rupeesToPaise(pay.amount) ?? 0, method: pay.method }), 'Supplier paid'))) {
      setPay(null);
      after();
      invalidate('/v1/hotel');
    }
  };
  const after = () => invalidate('/v1/inventory', '/v1/dashboard');

  const startPo = () => {
    const toBuy = (it?.items ?? []).filter((i) => i.suggestQty > 0);
    setNewPo({ lines: Object.fromEntries(toBuy.map((i) => [i.itemId, { qty: String(i.suggestQty), cost: String(i.costPaise / 100) }])) });
  };
  const savePo = async () => {
    if (!newPo?.vendorId) return;
    const lines = Object.entries(newPo.lines).filter(([, l]) => Number(l.qty) > 0).map(([itemId, l]) => ({ itemId, qty: Number(l.qty), unitCostPaise: rupeesToPaise(l.cost) ?? 0 }));
    const ok = await run(() => api.post('/v1/inventory/pos', { vendorId: newPo.vendorId, lines }), 'Order created');
    if (ok) {
      setNewPo(null);
      after();
    }
  };
  const act = async (po: PoOut, action: 'sent' | 'received' | 'cancelled') => {
    if (action === 'sent' && po.vendorPhone) {
      const msg = `Order from us:\n${po.lines.map((l) => `• ${l.name}: ${qty(l.qty, l.unit)}`).join('\n')}\nPlease confirm delivery date. Thank you.`;
      void Linking.openURL(`https://wa.me/91${po.vendorPhone}?text=${encodeURIComponent(msg)}`);
    }
    const ok = await run(() => api.post(`/v1/inventory/pos/${po.id}/${action}`, {}), action === 'received' ? 'Received — stock updated' : action === 'sent' ? 'Marked as sent' : 'Order cancelled');
    if (ok) after();
  };
  const saveVendor = async () => {
    if (!newVendor) return;
    const ok = await run(() => api.post('/v1/inventory/vendors', { name: newVendor.name, phone: newVendor.phone.replace(/\D/g, '').slice(-10) || '', categories: [] }), 'Supplier added');
    if (ok) {
      setNewVendor(null);
      after();
    }
  };
  if (!data || !vd) return <Screen title="Purchase orders"><Pending error={error} onRetry={refresh} shape={['segments', 'cards']} /></Screen>;
  const owed = data.pos.filter((p) => p.status === 'received' && !p.paidAt);
  return (
    <Screen
      title="Purchase orders"
      footer={manage ? (tab === 'orders' ? <BigButton icon="cart-plus" label="New order" onPress={startPo} disabled={!vd.vendors.length} disabledReason="Add a supplier first (Suppliers tab)" /> : <BigButton icon="account-plus-outline" label="Add supplier" onPress={() => setNewVendor({ name: '', phone: '' })} />) : undefined}
    >
      <Segmented options={[{ value: 'orders', label: 'Orders' }, { value: 'vendors', label: 'Suppliers' }]} value={tab} onChange={setTab} />
      {tab === 'orders' && owed.length ? <Card quiet><KeyValue k={`To pay suppliers (${owed.length})`} v={formatINR(owed.reduce((s, p) => s + p.totalPaise, 0))} bold tone="danger" /></Card> : null}
      {tab === 'orders' ? (
        data.pos.length ? (
          data.pos.map((po) => (
            <Card key={po.id} title={po.vendorName} tag={`${dateLabel(po.createdAt.slice(0, 10) as never)} · ${many(po.lines.length, 'item')}`} right={<Badge tone={STATUS[po.status].tone} label={STATUS[po.status].label} />}>
              {po.lines.map((l) => <KeyValue key={l.itemId} k={l.name} v={`${qty(l.qty, l.unit)} × ${formatINR(l.unitCostPaise)}`} />)}
              <KeyValue k="Total" v={formatINR(po.totalPaise)} bold />
              {po.paidAt ? <KeyValue k="Paid" v={`${formatINR(po.paidPaise ?? 0)} · ${po.paidMethod?.toUpperCase()}`} tone="success" /> : null}
              {po.status === 'received' && !po.paidAt && (manage || can('money.view')) ? <View className="mt-2"><BigButton compact icon="cash-check" label="Mark as paid" onPress={() => setPay({ po, amount: String(po.totalPaise / 100), method: 'upi' })} testID="po-paid" /></View> : null}
              {manage && (po.status === 'draft' || po.status === 'sent') ? (
                <View className="mt-2 flex-row gap-2">
                  {po.status === 'draft' ? <View className="flex-1"><BigButton compact variant="soft" icon="whatsapp" label="Send" onPress={() => void act(po, 'sent')} /></View> : null}
                  <View className="flex-1"><BigButton compact icon="package-down" label="Received" onPress={() => void act(po, 'received')} /></View>
                  <View className="flex-1"><BigButton compact variant="soft" icon="close" label="Cancel" onPress={() => void act(po, 'cancelled')} /></View>
                </View>
              ) : null}
            </Card>
          ))
        ) : (
          <EmptyState icon="cart-outline" title="No orders yet" body="New order fills itself with what you need for the next 7 days." />
        )
      ) : vd.vendors.length ? (
        vd.vendors.map((v) => (
          <Card key={v.id} title={v.name} tag={v.phone ? `+91 ${v.phone}` : 'No phone'} />
        ))
      ) : (
        <EmptyState icon="account-tie-outline" title="No suppliers yet" body="Add your sabzi wala, dairy, grocery supplier…" />
      )}
      <Sheet visible={!!newPo} onClose={() => setNewPo(null)} title="New purchase order">
        {newPo ? (
          <>
            <ChipPicker label="Supplier" options={vd.vendors.map((v) => ({ value: v.id, label: v.name }))} value={newPo.vendorId} onChange={(v) => setNewPo({ ...newPo, vendorId: v })} scroll />
            {(it?.items ?? []).map((i) => {
              const l = newPo.lines[i.itemId] ?? { qty: '', cost: String(i.costPaise / 100) };
              return (
                <View key={i.itemId} className="flex-row items-end gap-2">
                  <AppText className="flex-1 pb-4" weight={Number(l.qty) > 0 ? 'bold' : 'regular'}>{i.name}</AppText>
                  <View style={{ width: 96 }}><TextField label={UNIT_LABEL[i.unit]!} value={l.qty} onChangeText={(v) => setNewPo({ ...newPo, lines: { ...newPo.lines, [i.itemId]: { ...l, qty: v } } })} keyboardType="decimal-pad" /></View>
                  <View style={{ width: 96 }}><TextField label="₹ each" value={l.cost} onChangeText={(v) => setNewPo({ ...newPo, lines: { ...newPo.lines, [i.itemId]: { ...l, cost: v } } })} keyboardType="decimal-pad" /></View>
                </View>
              );
            })}
            <BigButton icon="content-save-outline" label="Create order" onPress={savePo} loading={busy} disabled={!newPo.vendorId || !Object.values(newPo.lines).some((l) => Number(l.qty) > 0)} disabledReason="Pick a supplier and at least one item" />
          </>
        ) : null}
      </Sheet>
      <Sheet visible={!!pay} onClose={() => setPay(null)} title={pay ? `Paid to ${pay.po.vendorName}` : ''}>
        {pay ? (
          <>
            <TextField label="Amount" prefix="₹" value={pay.amount} onChangeText={(v) => setPay({ ...pay, amount: v })} keyboardType="decimal-pad" />
            <ChipPicker label="How" options={[{ value: 'upi', label: 'UPI', icon: 'qrcode' }, { value: 'cash', label: 'Cash', icon: 'cash' }, { value: 'bank', label: 'Bank', icon: 'bank-outline' }, { value: 'card', label: 'Card', icon: 'credit-card-outline' }]} value={pay.method} onChange={(v) => setPay({ ...pay, method: v })} />
            <BigButton icon="content-save-outline" label="Save payment" onPress={savePay} loading={busy} disabled={!rupeesToPaise(pay.amount)} disabledReason="Enter the amount" />
          </>
        ) : null}
      </Sheet>
      <Sheet visible={!!newVendor} onClose={() => setNewVendor(null)} title="Add supplier">
        {newVendor ? (
          <>
            <TextField label="Name" value={newVendor.name} onChangeText={(v) => setNewVendor({ ...newVendor, name: v })} />
            <TextField label="WhatsApp number" prefix="+91" value={newVendor.phone} onChangeText={(v) => setNewVendor({ ...newVendor, phone: v })} keyboardType="phone-pad" />
            <BigButton icon="content-save-outline" label="Save" onPress={saveVendor} loading={busy} disabled={newVendor.name.trim().length < 2} disabledReason="Enter the supplier name" />
          </>
        ) : null}
      </Sheet>
    </Screen>
  );
}
