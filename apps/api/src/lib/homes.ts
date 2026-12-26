import { addDays, daysBetween, HOME_SITE_LABEL, roomGstPercent, type HomeSite } from '@atithi/shared';
import { all, audit, first, newId, nowIso } from './db';
import { ApiError, notFound } from './errors';
import { folio } from './folio';

const nightsOf = (from: string, to: string) => JSON.stringify(Array.from({ length: daysBetween(from, to) }, (_, i) => addDays(from, i)));
/** One statement whatever the length of the stay (the free plan allows 50 database calls per request). */
const takeNights = (db: D1Database, p: { roomId: string; orgId: string; stayId: string; from: string; to: string }) =>
  db.prepare('INSERT INTO room_nights (room_id, night, org_id, stay_id) SELECT ?, value, ?, ? FROM json_each(?)').bind(p.roomId, p.orgId, p.stayId, nightsOf(p.from, p.to));
const isClash = (e: unknown) => /UNIQUE|PRIMARY KEY|constraint/i.test(String(e));

/** Who already has the home on these nights. */
export async function clashFor(db: D1Database, roomId: string, from: string, to: string, except = '') {
  return first<{ id: string; guest_name: string; check_in: string; check_out: string; site: string | null; external_id: string | null }>(db,
    `SELECT s.id, s.guest_name, s.check_in, s.check_out, h.site, h.external_id FROM room_nights n JOIN stays s ON s.id = n.stay_id LEFT JOIN home_stays h ON h.stay_id = s.id
     WHERE n.room_id = ? AND n.night >= ? AND n.night < ? AND n.stay_id != ? ORDER BY n.night LIMIT 1`, roomId, from, to, except);
}

/** Books a home. The (room, night) rows make a double booking impossible, even when two people save at once. */
export async function bookHome(db: D1Database, p: { orgId: string; uid: string; roomId: string; guestName: string; guestPhone?: string; from: string; to: string; guests: number; ratePaise?: number; site: HomeSite; externalId?: string; cleaningFee: boolean }) {
  const u = await first<{ number: string; rate_paise: number; fee: number; gstin: string | null; low: number; high: number; threshold: number }>(db,
    `SELECT r.number, r.rate_paise, h.cleaning_fee_paise AS fee, o.gstin, o.room_gst_low_pct AS low, o.room_gst_high_pct AS high, o.room_gst_threshold_paise AS threshold
     FROM rooms r JOIN home_units u ON u.room_id = r.id JOIN homes h ON h.id = u.home_id JOIN orgs o ON o.id = r.org_id WHERE r.id = ? AND r.org_id = ? AND r.active = 1 AND h.active = 1`, p.roomId, p.orgId);
  if (!u) throw notFound('Home');
  const rate = p.ratePaise ?? u.rate_paise;
  // Most homes are not registered for GST, so tax is added only when the owner has given a GSTIN.
  const gst = u.gstin ? roomGstPercent(rate, { lowPct: u.low, highPct: u.high, thresholdPaise: u.threshold }) : 0;
  const id = newId('sy');
  const at = nowIso();
  try {
    await db.batch([
      db.prepare('INSERT INTO stays (id, org_id, room_id, guest_name, guest_phone, check_in, check_out, rate_paise, gst_percent, created_by, created_at, adults, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(id, p.orgId, p.roomId, p.guestName, p.guestPhone || null, p.from, p.to, rate, gst, p.uid, at, p.guests, p.site === 'direct' ? 'phone' : 'ota'),
      takeNights(db, { roomId: p.roomId, orgId: p.orgId, stayId: id, from: p.from, to: p.to }),
      db.prepare('INSERT INTO home_stays (stay_id, org_id, room_id, site, external_id) VALUES (?, ?, ?, ?, ?)').bind(id, p.orgId, p.roomId, p.site, p.externalId ?? null),
      ...(p.cleaningFee && u.fee > 0 ? [db.prepare("INSERT INTO folio_charges (id, org_id, stay_id, kind, description, amount_paise, gst_percent, created_by, created_at) VALUES (?, ?, ?, 'other', 'Cleaning fee', ?, ?, ?, ?)").bind(newId('fc'), p.orgId, id, u.fee, gst, p.uid, at)] : []),
      audit(db, { orgId: p.orgId, uid: p.uid, action: 'reserved', entity: 'stay', entityId: id, summary: `Booked ${u.number} for ${p.guestName} (${p.from} to ${p.to}, ${HOME_SITE_LABEL[p.site]})` }),
    ]);
  } catch (e) {
    if (!isClash(e)) throw e;
    const x = await clashFor(db, p.roomId, p.from, p.to);
    throw new ApiError(409, 'room_taken', `${u.number} is already booked for ${x?.guest_name ?? 'another guest'} on some of these nights.`, { conflict: x });
  }
  return id;
}

/** The booking site already collected the money: keep one payment line that always equals the stay and its cleaning fee. */
export async function settleOnSite(db: D1Database, p: { orgId: string; uid: string; stayId: string; site: HomeSite }) {
  const label = HOME_SITE_LABEL[p.site];
  await db.prepare('DELETE FROM folio_payments WHERE stay_id = ? AND org_id = ? AND reference = ?').bind(p.stayId, p.orgId, `Paid on ${label}`).run();
  const bill = await folio(db, p.orgId, p.stayId);
  // Food and extras are paid at the home, so they are not part of what the site collected.
  const extras = bill.lines.filter((l) => l.kind !== 'room' && l.description !== 'Cleaning fee').reduce((s, l) => s + Math.round(l.amountPaise * (1 + l.gstPercent / 100)), 0);
  const amount = bill.totals.balancePaise - extras;
  if (amount > 0) await db.prepare("INSERT INTO folio_payments (id, org_id, stay_id, amount_paise, method, reference, created_by, created_at) VALUES (?, ?, ?, ?, 'bank', ?, ?, ?)").bind(newId('fp'), p.orgId, p.stayId, amount, `Paid on ${label}`, p.uid, nowIso()).run();
}

/** Same booking, new dates (the guest changed it on the site). False when the new dates are taken. */
export async function moveStay(db: D1Database, p: { orgId: string; stayId: string; roomId: string; from: string; to: string }): Promise<boolean> {
  try {
    await db.batch([
      db.prepare('DELETE FROM room_nights WHERE stay_id = ?').bind(p.stayId),
      takeNights(db, p),
      db.prepare('UPDATE stays SET check_in = ?, check_out = ? WHERE id = ? AND org_id = ?').bind(p.from, p.to, p.stayId, p.orgId),
    ]);
    return true;
  } catch (e) {
    if (isClash(e)) return false;
    throw e;
  }
}

/** The homes this person looks after; null = all of them (owner and managers). */
export async function myHomes(db: D1Database, orgId: string, uid: string, boss: boolean): Promise<Set<string> | null> {
  if (boss) return null;
  return new Set((await all<{ home_id: string }>(db, 'SELECT home_id FROM home_caretakers WHERE org_id = ? AND uid = ?', orgId, uid)).map((r) => r.home_id));
}
