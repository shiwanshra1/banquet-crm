import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { addDays, todayIST, type IsoDate } from '@atithi/shared';
import { AppText, Badge, BigButton, Card, ChipPicker, DateField, EmptyState, HoldToConfirm, KeyValue, ListRow, Pending, PressScale, Screen, Segmented, Sheet, TextField } from '@/components';
import { color, useTheme } from '@/theme';
import { api, ApiFail } from '@/lib/api';
import { useSession } from '@/lib/session';
import { invalidate, useApi } from '@/lib/store';
import { dateLabel, formatINR, paiseToInput, rupeesToPaise } from '@/lib/format';
import { callPhone, useAddParam } from '@/lib/links';
import { useSubmit } from '@/lib/useSubmit';
import type { Room, StayOut } from '@/lib/types';

interface Grid { from: string; dates: string[]; nights: { roomId: string; night: string; stayId: string; guestName: string; status: string }[]; occupancy: { date: string; taken: number; rooms: number }[] }
const STATUS = { reserved: { label: 'Arriving', tone: 'blue' }, in: { label: 'In house', tone: 'green' }, out: { label: 'Left', tone: 'grey' }, cancelled: { label: 'Cancelled', tone: 'danger' } } as const;

/** Rooms: 14-night grid (who is in which room), arrivals and in-house list, reserve / check in / check out. */
export default function Rooms() {
  useTheme();
  const { can } = useSession();
  const today = todayIST();
  const [from, setFrom] = useState<IsoDate>(today);
  const [tab, setTab] = useState<'grid' | 'list'>('grid');
  const { data: rm, error, refresh: refreshRooms } = useApi<{ rooms: Room[] }>('/v1/rooms');
  const { data: grid, error: gridError, refresh, refreshing } = useApi<Grid>(`/v1/rooms/grid?from=${from}&days=14`);
  const { data: st } = useApi<{ stays: StayOut[] }>('/v1/rooms/stays');
  const { run, busy, fields } = useSubmit();
  const [add, setAdd] = useState<{ roomId?: string; guestName: string; guestPhone: string; checkIn: IsoDate; checkOut: IsoDate; rate: string } | null>(null);
  const [open, setOpen] = useState<StayOut | null>(null);
  const [newRooms, setNewRooms] = useState<{ numbers: string; type: string; rate: string } | null>(null);
  const digits = (add?.guestPhone ?? '').replace(/\D/g, '').slice(-10);
  const { data: past } = useApi<{ guest: { name: string; visits: number; lastOn: string; lastRoom: string; owingPaise: number; hasId: boolean } | null }>(/^[6-9]\d{9}$/.test(digits) ? `/v1/rooms/stays/guest?phone=${digits}` : null);
  const [clash, setClash] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [change, setChange] = useState<{ stay: StayOut; roomId: string; checkIn: IsoDate; checkOut: IsoDate; rate: string } | null>(null);
  useAddParam(() => setAdd({ guestName: '', guestPhone: '', checkIn: today, checkOut: addDays(today, 1), rate: '' }));
  const after = () => invalidate('/v1/rooms', '/v1/reports', '/v1/hotel', '/v1/command', '/v1/dashboard');

  const reserve = async (hereNow = false) => {
    if (!add?.roomId || saving) return;
    setClash(undefined);
    setSaving(true);
    try {
      const made = await api.post<{ id: string }>('/v1/rooms/stays', { roomId: add.roomId, guestName: add.guestName, guestPhone: add.guestPhone.replace(/\D/g, '').slice(-10), checkIn: add.checkIn, checkOut: add.checkOut, ratePaise: rupeesToPaise(add.rate) });
      after();
      setAdd(null);
      if (hereNow) {
        // The bill page has the ID form, which is what a walk-in needs next.
        await run(() => api.post(`/v1/rooms/stays/${made.id}/in`), 'Checked in');
        after();
        router.push(`/folio/${made.id}` as never);
      }
    } catch (e) {
      if (e instanceof ApiFail && e.code === 'room_taken') {
        const c = e.details?.conflict as { guest_name?: string; check_in?: string; check_out?: string } | undefined;
        setClash(c ? `Taken by ${c.guest_name} (${c.check_in} → ${c.check_out})` : e.message);
      } else await run(() => Promise.reject(e));
    } finally {
      setSaving(false);
    }
  };
  const act = async (s: StayOut, action: 'in' | 'out' | 'cancelled') => {
    const ok = await run(() => api.post(`/v1/rooms/stays/${s.id}/${action}`), action === 'in' ? 'Checked in' : action === 'out' ? 'Checked out' : 'Reservation cancelled');
    if (ok) {
      after();
      setOpen(null);
    }
  };
  const saveChange = async () => {
    if (!change) return;
    const s = change.stay;
    const body = {
      roomId: change.roomId !== s.roomId ? change.roomId : undefined,
      checkIn: s.status === 'reserved' && change.checkIn !== s.checkIn ? change.checkIn : undefined,
      checkOut: change.checkOut !== s.checkOut ? change.checkOut : undefined,
      ratePaise: rupeesToPaise(change.rate) !== s.ratePaise ? rupeesToPaise(change.rate) : undefined,
    };
    if (await run(() => api.post(`/v1/rooms/stays/${s.id}/change`, body), 'Stay updated')) {
      after();
      setChange(null);
    }
  };
  const saveRooms = async () => {
    if (!newRooms) return;
    const m = newRooms.numbers.trim().match(/^(\d+)\s*-\s*(\d+)$/);
    const nums = m ? Array.from({ length: Math.min(100, Number(m[2]) - Number(m[1]) + 1) }, (_, i) => String(Number(m[1]) + i)) : newRooms.numbers.split(',').map((x) => x.trim()).filter(Boolean);
    const ok = await run(() => api.post('/v1/rooms', { rooms: nums.map((number) => ({ number, type: newRooms.type || 'standard', ratePaise: rupeesToPaise(newRooms.rate) ?? 0, floor: number.length >= 3 ? number[0] : '' })) }), `${nums.length} rooms added`);
    if (ok) {
      after();
      setNewRooms(null);
    }
  };

  const rooms = rm?.rooms ?? [];
  const at = (roomId: string, d: string) => grid?.nights.find((n) => n.roomId === roomId && n.night === d);
  const stays = st?.stays ?? [];
  const CELL = 40;
  return (
    <Screen
      title="Rooms"
      subtitle={grid && from === today ? `Tonight ${grid.nights.filter((n) => n.night === today && n.status !== 'out').length} of ${rooms.length} occupied` : undefined}
      onRefresh={refresh}
      refreshing={refreshing}
      footer={rooms.length ? <BigButton icon="bed-outline" label="Reserve a room" onPress={() => setAdd({ guestName: '', guestPhone: '', checkIn: today, checkOut: addDays(today, 1), rate: '' })} /> : undefined}
    >
      <Segmented options={[{ value: 'grid', label: '14 nights' }, { value: 'list', label: `Arrivals & in-house (${stays.length})` }]} value={tab} onChange={setTab} />
      {!rm || !grid ? <Pending error={error ?? gridError} onRetry={() => { refreshRooms(); refresh(); }} shape={tab === 'grid' ? ['nights'] : ['list']} /> : !rooms.length ? (
        <EmptyState icon="bed-outline" title="No rooms yet" body="Add your rooms once — e.g. 101-110." action={can('org.manage') ? 'Add rooms' : undefined} onAction={() => setNewRooms({ numbers: '101-110', type: 'deluxe', rate: '2500' })} />
      ) : tab === 'grid' ? (
        <Card>
          <DateField label="From" value={from} onChange={setFrom} allowPast />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mt-2">
            <View>
              <View className="flex-row">
                <View style={{ width: 56 }} />
                {grid.dates.map((d) => (
                  <View key={d} style={{ width: CELL }} className="items-center">
                    <AppText variant="tag" tone={d === today ? 'primary' : 'muted'} weight="bold">{Number(d.slice(8))}</AppText>
                  </View>
                ))}
              </View>
              {rooms.map((r) => (
                <View key={r.id} className="flex-row items-center" style={{ height: CELL }}>
                  <AppText weight="bold" style={{ width: 56 }}>{r.number}</AppText>
                  {grid.dates.map((d) => {
                    const n = at(r.id, d);
                    return (
                      <PressScale
                        key={d}
                        scale={0.88}
                        accessibilityRole="button"
                        accessibilityLabel={`${r.number} ${d}: ${n ? n.guestName : 'free'}`}
                        onPress={() => {
                          const s = n && stays.find((x) => x.id === n.stayId);
                          if (s) setOpen(s);
                          else if (!n && d >= today) setAdd({ roomId: r.id, guestName: '', guestPhone: '', checkIn: d, checkOut: addDays(d, 1), rate: paiseToInput(r.ratePaise) });
                        }}
                        style={{ width: CELL - 4, height: CELL - 8, margin: 2, borderRadius: 8, backgroundColor: n ? (n.status === 'in' ? color.successFill : n.status === 'out' ? color.inkMuted : color.action) : color.successSoft, opacity: d < today ? 0.5 : 1 }}
                      >
                        <View />
                      </PressScale>
                    );
                  })}
                </View>
              ))}
            </View>
          </ScrollView>
          <View className="mt-2 flex-row flex-wrap gap-x-4 gap-y-1">
            <AppText variant="caption" tone="muted"><AppText style={{ color: color.action }}>■</AppText> Reserved</AppText>
            <AppText variant="caption" tone="muted"><AppText style={{ color: color.successFill }}>■</AppText> In house</AppText>
            <AppText variant="caption" tone="muted"><AppText style={{ color: color.inkMuted }}>■</AppText> Left</AppText>
            <AppText variant="caption" tone="muted">Tap a free square to book</AppText>
          </View>
        </Card>
      ) : stays.length ? (
        <Card>
          {stays.map((s) => (
            <ListRow key={s.id} icon={s.status === 'in' ? 'bed' : 'bag-suitcase-outline'} iconBg={s.status === 'in' ? color.successSoft : color.primarySoft} iconColor={s.status === 'in' ? color.success : color.primary} title={`${s.roomNumber} · ${s.guestName}`} subtitle={`${dateLabel(s.checkIn)} → ${dateLabel(s.checkOut)} · ${s.nights} night${s.nights > 1 ? 's' : ''}`} right={s.overdue ? <Badge tone="danger" label="Past check-out" /> : <Badge tone={STATUS[s.status].tone} label={STATUS[s.status].label} />} onPress={() => setOpen(s)} />
          ))}
        </Card>
      ) : (
        <EmptyState icon="bag-suitcase-outline" title="No arrivals or guests in house" />
      )}
      {rooms.length && can('org.manage') ? <AppText variant="label" weight="bold" tone="primary" className="text-center" onPress={() => setNewRooms({ numbers: '', type: 'deluxe', rate: '' })}>+ Add rooms</AppText> : null}

      <Sheet visible={!!add} onClose={() => setAdd(null)} title="Reserve a room">
        {add ? (
          <>
            <ChipPicker label="Room" icon="bed-outline" options={rooms.map((r) => ({ value: r.id, label: `${r.number} · ${r.type}` }))} value={add.roomId} onChange={(v) => setAdd({ ...add, roomId: v, rate: add.rate || paiseToInput(rooms.find((r) => r.id === v)?.ratePaise) })} scroll />
            <TextField label="Mobile" prefix="+91" value={add.guestPhone} onChangeText={(v) => setAdd({ ...add, guestPhone: v })} keyboardType="phone-pad" error={fields.guestPhone} />
            {past?.guest ? (
              <PressScale onPress={() => setAdd({ ...add, guestName: past.guest!.name })} accessibilityRole="button" className="rounded-tile bg-primary-soft p-4" testID="past-guest">
                <AppText weight="bold">{past.guest.name}</AppText>
                <AppText variant="caption" tone="muted">{past.guest.visits === 1 ? 'Stayed once' : `Stayed ${past.guest.visits} times`} · Room {past.guest.lastRoom} · {dateLabel(past.guest.lastOn as IsoDate)}</AppText>
                {past.guest.owingPaise > 0 ? <AppText variant="caption" tone="danger">Left owing {formatINR(past.guest.owingPaise)}</AppText> : null}
              </PressScale>
            ) : null}
            <TextField label="Guest name" value={add.guestName} onChangeText={(v) => setAdd({ ...add, guestName: v })} error={fields.guestName} />
            <View className="flex-row gap-2">
              <View className="flex-1"><DateField label="Check in" value={add.checkIn} onChange={(d) => setAdd({ ...add, checkIn: d, checkOut: add.checkOut <= d ? addDays(d, 1) : add.checkOut })} /></View>
              <View className="flex-1"><DateField label="Check out" value={add.checkOut} onChange={(d) => setAdd({ ...add, checkOut: d })} error={fields.checkOut} /></View>
            </View>
            <TextField label="Rate per night" prefix="₹" value={add.rate} onChangeText={(v) => setAdd({ ...add, rate: v })} keyboardType="decimal-pad" />
            {clash ? <AppText tone="danger">{clash}</AppText> : null}
            <BigButton icon="content-save-outline" label="Reserve" onPress={() => reserve()} loading={busy || saving} disabled={!add.roomId || add.guestName.trim().length < 2} disabledReason="Pick a room and enter the guest's name" />
            {add.checkIn === today ? <BigButton variant="success" icon="login-variant" label="Guest is here: check in now" onPress={() => reserve(true)} loading={busy || saving} disabled={!add.roomId || add.guestName.trim().length < 2} disabledReason="Pick a room and enter the guest's name" testID="walk-in" /> : null}
          </>
        ) : null}
      </Sheet>
      <Sheet visible={!!open} onClose={() => setOpen(null)} title={open ? `Room ${open.roomNumber} · ${open.guestName}` : ''}>
        {open ? (
          <>
            <KeyValue k="Stay" v={`${dateLabel(open.checkIn)} → ${dateLabel(open.checkOut)}`} />
            <KeyValue k="Nights" v={String(open.nights)} />
            <KeyValue k="Total incl. GST" v={formatINR(open.totalPaise)} bold />
            {open.status !== 'cancelled' ? <BigButton variant="secondary" icon="receipt-text-outline" label="Guest bill, ID & payments" onPress={() => { setOpen(null); router.push(`/folio/${open.id}` as never); }} /> : null}
            {open.overdue ? <AppText tone="danger" weight="medium">Was due to leave on {dateLabel(open.checkOut)}. Extend the stay or check out.</AppText> : null}
            {open.status === 'reserved' || open.status === 'in' ? <BigButton variant="secondary" icon="calendar-edit" label={open.status === 'in' ? 'Extend or move room' : 'Change dates or room'} onPress={() => { const s = open; setOpen(null); setChange({ stay: s, roomId: s.roomId, checkIn: s.checkIn as IsoDate, checkOut: (s.overdue ? addDays(today, 1) : s.checkOut) as IsoDate, rate: paiseToInput(s.ratePaise) }); }} testID="stay-change" /> : null}
            {open.guestPhone ? <BigButton variant="soft" icon="phone-outline" label="Call guest" onPress={() => callPhone(open.guestPhone)} /> : null}
            {open.status === 'reserved' ? <BigButton variant="success" icon="login-variant" label="Check in" onPress={() => void act(open, 'in')} loading={busy} /> : null}
            {open.status === 'in' ? <BigButton icon="logout-variant" label="Check out (opens the bill)" onPress={() => { setOpen(null); router.push(`/folio/${open.id}` as never); }} /> : null}
            {open.status === 'reserved' ? <HoldToConfirm label="Hold to cancel reservation" holdLabel="Keep holding…" icon="close-circle-outline" onConfirm={() => void act(open, 'cancelled')} /> : null}
          </>
        ) : null}
      </Sheet>
      <Sheet visible={!!change} onClose={() => setChange(null)} title={change ? `${change.stay.guestName} · ${change.stay.roomNumber}` : ''}>
        {change ? (
          <>
            <ChipPicker label="Room" icon="bed-outline" options={rooms.map((r) => ({ value: r.id, label: `${r.number} · ${r.type}` }))} value={change.roomId} onChange={(v) => setChange({ ...change, roomId: v })} scroll />
            <View className="flex-row gap-2">
              {change.stay.status === 'reserved' ? <View className="flex-1"><DateField label="Check in" value={change.checkIn} onChange={(d) => setChange({ ...change, checkIn: d, checkOut: change.checkOut <= d ? addDays(d, 1) : change.checkOut })} error={fields.checkIn} /></View> : null}
              <View className="flex-1"><DateField label="Check out" value={change.checkOut} onChange={(d) => setChange({ ...change, checkOut: d })} error={fields.checkOut} /></View>
            </View>
            <TextField label="Rate per night" prefix="₹" value={change.rate} onChangeText={(v) => setChange({ ...change, rate: v })} keyboardType="decimal-pad" />
            <BigButton icon="content-save-outline" label="Save" onPress={saveChange} loading={busy} testID="stay-change-save" />
          </>
        ) : null}
      </Sheet>
      <Sheet visible={!!newRooms} onClose={() => setNewRooms(null)} title="Add rooms">
        {newRooms ? (
          <>
            <TextField label="Room numbers" value={newRooms.numbers} onChangeText={(v) => setNewRooms({ ...newRooms, numbers: v })} hint="“101-110” or “101, 102, 201”" />
            <View className="flex-row gap-2">
              <View className="flex-1"><TextField label="Type" value={newRooms.type} onChangeText={(v) => setNewRooms({ ...newRooms, type: v })} /></View>
              <View className="flex-1"><TextField label="Rate per night" prefix="₹" value={newRooms.rate} onChangeText={(v) => setNewRooms({ ...newRooms, rate: v })} keyboardType="decimal-pad" /></View>
            </View>
            <BigButton icon="content-save-outline" label="Add rooms" onPress={saveRooms} loading={busy} disabled={!newRooms.numbers.trim() || !rupeesToPaise(newRooms.rate)} disabledReason="Numbers and rate needed" />
          </>
        ) : null}
      </Sheet>
      <View style={{ height: 4, backgroundColor: color.background }} />
    </Screen>
  );
}
