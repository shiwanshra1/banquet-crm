import { Hono } from 'hono';
import { z } from 'zod';
import {
  DIETS, EVENT_TYPES, ITEM_CATEGORIES, PAY_TYPES, UNITS, addDays, headerIndex, monthRange, parseTable, readDate, toCsv, todayIST, type Permission,
} from '@atithi/shared';
import type { AppEnv } from '../env';
import { all, audit, first, newId, nowIso, randomToken, sha256 } from '../lib/db';
import { ApiError, parse } from '../lib/errors';
import { has, requireOrg } from '../middleware/auth';
import { payrollFor, payrollTable } from './hr';

/**
 * Excel in and out without any paid service or file upload:
 *  - Import: copy cells in Excel / Google Sheets and paste them into the app (tab-separated), or paste a CSV.
 *    The server checks every row first (dry run), then adds them all at once.
 *  - Export: the app asks for a one-time link and opens it; the phone downloads a CSV that Excel opens directly.
 */
export const io = new Hono<AppEnv>();
io.use('*', requireOrg);

// ── Import ────────────────────────────────────────────────────────────────
type Key = 'room_no' | 'floor' | 'room_type' | 'rate' | 'name' | 'phone' | 'job' | 'department' | 'pay_type' | 'pay' | 'joined_on' | 'category' | 'unit' | 'cost' | 'reorder_at' | 'opening_stock' | 'price' | 'diet' | 'gstin' | 'event' | 'event_date' | 'guests' | 'notes';
type Col = { key: Key; label: string; example: string; required?: boolean };
type Row = Record<Key, string>;
const TEMPLATES: Record<string, { perm: Permission; title: string; cols: Col[] }> = {
  rooms: { perm: 'org.manage', title: 'Rooms', cols: [
    { key: 'room_no', label: 'Room No', example: '101', required: true }, { key: 'floor', label: 'Floor', example: '1' },
    { key: 'room_type', label: 'Room Type', example: 'Deluxe', required: true }, { key: 'rate', label: 'Rate (Rs)', example: '3000' },
  ] },
  staff: { perm: 'hrms.manage', title: 'Staff', cols: [
    { key: 'name', label: 'Name', example: 'Ramesh Kumar', required: true }, { key: 'phone', label: 'Phone', example: '9876543210' },
    { key: 'job', label: 'Job', example: 'Waiter' }, { key: 'department', label: 'Department', example: 'service' },
    { key: 'pay_type', label: 'Pay Type', example: 'monthly', required: true }, { key: 'pay', label: 'Pay (Rs)', example: '15000', required: true },
    { key: 'joined_on', label: 'Joined On', example: '2025-04-01' },
  ] },
  items: { perm: 'inventory.manage', title: 'Stock items', cols: [
    { key: 'name', label: 'Name', example: 'Paneer', required: true }, { key: 'category', label: 'Category', example: 'dairy', required: true },
    { key: 'unit', label: 'Unit', example: 'kg', required: true }, { key: 'cost', label: 'Cost per unit (Rs)', example: '320' },
    { key: 'reorder_at', label: 'Reorder At', example: '5' }, { key: 'opening_stock', label: 'Opening Stock', example: '12' },
  ] },
  menu: { perm: 'org.manage', title: 'Menu', cols: [
    { key: 'name', label: 'Dish', example: 'Paneer Tikka', required: true }, { key: 'category', label: 'Category', example: 'Starters' },
    { key: 'price', label: 'Price (Rs)', example: '280', required: true }, { key: 'diet', label: 'Veg / Non-veg', example: 'veg' },
  ] },
  vendors: { perm: 'inventory.manage', title: 'Suppliers', cols: [
    { key: 'name', label: 'Name', example: 'Sharma Dairy', required: true }, { key: 'phone', label: 'Phone', example: '9876500000' },
    { key: 'gstin', label: 'GSTIN', example: '' },
  ] },
  leads: { perm: 'crm.manage', title: 'Banquet leads', cols: [
    { key: 'name', label: 'Name', example: 'Asha Verma', required: true }, { key: 'phone', label: 'Phone', example: '9876511111', required: true },
    { key: 'event', label: 'Event', example: 'wedding' }, { key: 'event_date', label: 'Event Date', example: '14/02/2027' },
    { key: 'guests', label: 'Guests', example: '300' }, { key: 'notes', label: 'Notes', example: 'Wants the lawn' },
  ] },
};

io.get('/import/templates', (c) => c.json({
  templates: Object.entries(TEMPLATES).filter(([, t]) => has(c, t.perm)).map(([kind, t]) => ({
    kind, title: t.title, columns: t.cols.map((x) => ({ label: x.label, required: !!x.required, example: x.example })),
    tsv: `${t.cols.map((x) => x.label).join('\t')}\n${t.cols.map((x) => x.example).join('\t')}`,
  })),
}));

const rs = (v: string) => {
  const n = Number(v.replace(/[₹,\s]/g, '').replace(/^rs\.?/i, ''));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : NaN;
};
const num = (v: string) => (v === '' ? 0 : Number(v.replace(/,/g, '')));
/** Digits only, without +91 or a leading 0. A ten-digit number that itself starts with 91 stays whole. */
const cleanPhone = (v: string) => { const d = v.replace(/\D/g, ''); return (d.length === 12 && d.startsWith('91') ? d.slice(2) : d.length === 11 && d.startsWith('0') ? d.slice(1) : d) || null; };
const phoneOk = (v: string) => v === '' || /^[6-9]\d{9}$/.test(cleanPhone(v) ?? '');
const lc = (v: string) => v.trim().toLowerCase().replace(/[\s-]+/g, '_');

io.post('/import/:kind', async (c) => {
  const kind = c.req.param('kind');
  const t = TEMPLATES[kind];
  if (!t) throw new ApiError(404, 'not_found', 'Unknown import.');
  if (!has(c, t.perm)) throw new ApiError(403, 'forbidden', 'Your role cannot do this.');
  const { text, dryRun, skipBad } = parse(z.object({ text: z.string().min(1).max(500_000), dryRun: z.boolean().default(true), skipBad: z.boolean().default(false) }), await c.req.json());
  const table = parseTable(text);
  if (table.length < 2) throw new ApiError(400, 'invalid', 'Paste the header row and at least one row of data.');
  if (table.length > 1001) throw new ApiError(400, 'invalid', 'At most 1,000 rows at a time.');
  const idx = headerIndex(table[0]!);
  // Match columns by label or by key ("Room No" or "room_no").
  const norm = (label: string) => Object.keys(headerIndex([label]))[0] ?? '';
  const colIdx: Record<string, number | undefined> = Object.fromEntries(t.cols.map((col) => [col.key, idx[col.key] ?? idx[norm(col.label)]]));
  const missing = t.cols.filter((col) => col.required && colIdx[col.key] === undefined).map((col) => col.label);
  if (missing.length) throw new ApiError(400, 'missing_columns', `Missing column${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}. Use the template's header row.`, { missing });
  const db = c.env.DB;
  const orgId = c.get('orgId');
  const blank = Object.fromEntries(Object.values(TEMPLATES).flatMap((x) => x.cols.map((col) => [col.key, '']))) as Row;
  const rows: Row[] = table.slice(1).map((cells) => ({ ...blank, ...Object.fromEntries(t.cols.map((col) => [col.key, colIdx[col.key] === undefined ? '' : (cells[colIdx[col.key]!] ?? '').trim()])) }));

  const errors: { row: number; message: string }[] = [];
  const stmts: D1PreparedStatement[] = [];
  const err = (i: number, m: string) => errors.push({ row: i + 2, message: m });

  /** Names already saved, so the same file can be brought in twice without doubling the list. */
  const have = async (sql: string) => new Set((await all<{ k: string }>(db, sql, orgId)).map((r) => r.k));
  const again = (seen: Set<string>, i: number, k: string, what: string) => {
    if (seen.has(k)) { err(i, `${what} is already on the list`); return true; }
    seen.add(k);
    return false;
  };

  if (kind === 'rooms') {
    const types = await all<{ id: string; name: string; base_rate_paise: number }>(db, 'SELECT id, name, base_rate_paise FROM room_types WHERE org_id = ?', orgId);
    const existing = new Set((await all<{ number: string }>(db, 'SELECT number FROM rooms WHERE org_id = ?', orgId)).map((r) => r.number));
    const newTypes = new Map<string, string>();
    rows.forEach((r, i) => {
      if (!r.room_no) return err(i, 'Room number is empty');
      if (existing.has(r.room_no)) return err(i, `Room ${r.room_no} already exists`);
      existing.add(r.room_no);
      const rate = r.rate ? rs(r.rate) : NaN;
      if (r.rate && Number.isNaN(rate)) return err(i, `Rate "${r.rate}" is not a number`);
      let type = types.find((x) => x.name.toLowerCase() === r.room_type.toLowerCase());
      if (!type) {
        if (Number.isNaN(rate)) return err(i, `New room type "${r.room_type}" needs a rate`);
        const tid = newTypes.get(r.room_type.toLowerCase()) ?? newId('rt');
        if (!newTypes.has(r.room_type.toLowerCase())) {
          newTypes.set(r.room_type.toLowerCase(), tid);
          stmts.push(db.prepare('INSERT INTO room_types (id, org_id, name, base_rate_paise) VALUES (?, ?, ?, ?)').bind(tid, orgId, r.room_type, rate));
        }
        type = { id: tid, name: r.room_type, base_rate_paise: rate };
      }
      const rt = type;
      stmts.push(db.prepare('INSERT INTO rooms (id, org_id, number, type, rate_paise, floor, room_type_id) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(newId('rm'), orgId, r.room_no, rt.name, Number.isNaN(rate) ? rt.base_rate_paise : rate, r.floor, rt.id));
    });
  } else if (kind === 'staff') {
    const seen = await have("SELECT lower(name) || '|' || COALESCE(phone, '') AS k FROM staff WHERE org_id = ?");
    rows.forEach((r, i) => {
      if (r.name.length < 2) return err(i, 'Name is empty');
      if (!phoneOk(r.phone)) return err(i, `Phone "${r.phone}" is not a 10-digit mobile number`);
      const payType = lc(r.pay_type);
      if (!(PAY_TYPES as readonly string[]).includes(payType)) return err(i, `Pay type must be monthly, daily or hourly`);
      const pay = rs(r.pay);
      if (Number.isNaN(pay)) return err(i, `Pay "${r.pay}" is not a number`);
      const joined = r.joined_on ? readDate(r.joined_on) : '';
      if (r.joined_on && !joined) return err(i, `Joined On "${r.joined_on}" is not a date. Write it like 01/04/2025`);
      if (again(seen, i, `${r.name.toLowerCase()}|${cleanPhone(r.phone) ?? ''}`, r.name)) return;
      stmts.push(db.prepare('INSERT INTO staff (id, org_id, name, phone, title, pay_type, rate_paise, joined_on, created_at, department) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(newId('st'), orgId, r.name, cleanPhone(r.phone), r.job, payType, pay, joined || null, nowIso(), lc(r.department)));
    });
  } else if (kind === 'items') {
    const at = nowIso();
    const seen = await have('SELECT lower(name) AS k FROM items WHERE org_id = ? AND active = 1');
    rows.forEach((r, i) => {
      if (r.name.length < 2) return err(i, 'Name is empty');
      const category = lc(r.category);
      const unit = lc(r.unit);
      if (!(ITEM_CATEGORIES as readonly string[]).includes(category)) return err(i, `Category must be one of: ${ITEM_CATEGORIES.join(', ')}`);
      if (!(UNITS as readonly string[]).includes(unit)) return err(i, `Unit must be one of: ${UNITS.join(', ')}`);
      const cost = r.cost ? rs(r.cost) : 0;
      const reorder = num(r.reorder_at);
      const opening = num(r.opening_stock);
      if (Number.isNaN(cost) || Number.isNaN(reorder) || Number.isNaN(opening) || reorder < 0 || opening < 0) return err(i, 'Cost, Reorder At and Opening Stock must be numbers');
      if (again(seen, i, r.name.toLowerCase(), r.name)) return;
      const id = newId('it');
      stmts.push(db.prepare('INSERT INTO items (id, org_id, name, category, unit, reorder_level, cost_paise) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(id, orgId, r.name, category, unit, reorder, cost));
      if (opening) stmts.push(db.prepare("INSERT INTO stock_moves (id, org_id, item_id, type, qty, unit_cost_paise, note, by_uid, created_at) VALUES (?, ?, ?, 'adjust', ?, ?, 'Opening stock (import)', ?, ?)").bind(newId('mv'), orgId, id, opening, cost, c.get('caller').uid, at));
    });
  } else if (kind === 'menu') {
    const seen = await have('SELECT lower(name) AS k FROM menu_items WHERE org_id = ?');
    rows.forEach((r, i) => {
      if (r.name.length < 2) return err(i, 'Dish name is empty');
      const price = rs(r.price);
      if (Number.isNaN(price)) return err(i, `Price "${r.price}" is not a number`);
      const d = lc(r.diet || 'veg').replace('nonveg', 'non_veg');
      const diet = d.startsWith('non') ? 'non_veg' : d;
      if (!(DIETS as readonly string[]).includes(diet)) return err(i, 'Veg / Non-veg must be veg, non_veg, jain or vegan');
      if (again(seen, i, r.name.toLowerCase(), r.name)) return;
      stmts.push(db.prepare('INSERT INTO menu_items (id, org_id, name, category, price_paise, diet) VALUES (?, ?, ?, ?, ?, ?)').bind(newId('mi'), orgId, r.name, r.category || 'other', price, diet));
    });
  } else if (kind === 'vendors') {
    const seen = await have('SELECT lower(name) AS k FROM vendors WHERE org_id = ?');
    rows.forEach((r, i) => {
      if (r.name.length < 2) return err(i, 'Name is empty');
      if (!phoneOk(r.phone)) return err(i, `Phone "${r.phone}" is not a 10-digit mobile number`);
      if (again(seen, i, r.name.toLowerCase(), r.name)) return;
      stmts.push(db.prepare('INSERT INTO vendors (id, org_id, name, phone, gstin) VALUES (?, ?, ?, ?, ?)').bind(newId('vn'), orgId, r.name, cleanPhone(r.phone), r.gstin || null));
    });
  } else if (kind === 'leads') {
    const at = nowIso();
    const seen = await have("SELECT phone || '|' || COALESCE(event_date, '') AS k FROM leads WHERE org_id = ?");
    rows.forEach((r, i) => {
      if (r.name.length < 2) return err(i, 'Name is empty');
      const phone = cleanPhone(r.phone);
      if (!phone || !phoneOk(r.phone)) return err(i, `Phone "${r.phone}" is not a 10-digit mobile number`);
      const event = lc(r.event || 'other');
      const date = r.event_date ? readDate(r.event_date) : '';
      if (r.event_date && !date) return err(i, `Event Date "${r.event_date}" is not a date. Write it like 14/02/2027`);
      const guests = num(r.guests);
      if (!Number.isInteger(guests) || guests < 0 || guests > 50_000) return err(i, `Guests "${r.guests}" is not a number`);
      if (again(seen, i, `${phone}|${date}`, r.name)) return;
      stmts.push(db.prepare("INSERT INTO leads (id, org_id, name, phone, source, event_type, event_date, guests, notes, stage, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, 'phone', ?, ?, ?, ?, 'new', ?, ?, ?)")
        .bind(newId('ld'), orgId, r.name, phone, (EVENT_TYPES as readonly string[]).includes(event) ? event : 'other', date || null, guests || null, r.notes.slice(0, 2000), c.get('caller').uid, at, at));
    });
  }

  const ok = rows.length - errors.length;
  // The good rows can go in while the bad ones are listed, so one wrong phone number does not hold back 200 people.
  if (dryRun || !ok || (errors.length && !skipBad)) return c.json({ dryRun: true, rows: rows.length, ok, errors: errors.slice(0, 100), preview: rows.slice(0, 5) });
  for (let i = 0; i < stmts.length; i += 90) await db.batch(stmts.slice(i, i + 90));
  await audit(db, { orgId, uid: c.get('caller').uid, action: 'import', entity: kind, summary: `Imported ${ok} ${t.title.toLowerCase()} from Excel` }).run();
  return c.json({ dryRun: false, rows: rows.length, added: ok, errors: errors.slice(0, 100) }, 201);
});

// ── Export ────────────────────────────────────────────────────────────────
const EXPORTS: Record<string, { perm: Permission; title: string }> = {
  enquiries: { perm: 'enquiry.manage', title: 'Enquiries' },
  stays: { perm: 'rooms.manage', title: 'Room stays' },
  staff: { perm: 'hrms.manage', title: 'Staff' },
  payroll: { perm: 'hrms.manage', title: 'Payroll' },
  stock: { perm: 'inventory.view', title: 'Stock' },
  expenses: { perm: 'money.view', title: 'Petty cash' },
  revenue: { perm: 'reports.view', title: 'Daily revenue' },
  gst: { perm: 'reports.view', title: 'GST invoices' },
  leads: { perm: 'crm.manage', title: 'Banquet leads' },
};

io.get('/export/kinds', (c) => c.json({ kinds: Object.entries(EXPORTS).filter(([, e]) => has(c, e.perm)).map(([kind, e]) => ({ kind, title: e.title })) }));

/** A one-time link valid for 10 minutes; the app opens it and the phone saves the CSV. */
io.post('/export/token', async (c) => {
  const b = parse(z.object({ kind: z.string(), from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional() }), await c.req.json());
  const e = EXPORTS[b.kind];
  if (!e) throw new ApiError(404, 'not_found', 'Unknown export.');
  if (!has(c, e.perm)) throw new ApiError(403, 'forbidden', 'Your role cannot do this.');
  const token = randomToken();
  await c.env.DB.prepare('INSERT INTO export_tokens (token_hash, org_id, uid, kind, params_json, expires_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(await sha256(token), c.get('orgId'), c.get('caller').uid, b.kind, JSON.stringify({ from: b.from, to: b.to, month: b.month }), new Date(Date.now() + 10 * 60_000).toISOString()).run();
  const origin = new URL(c.req.url).origin;
  return c.json({ url: `${origin}/x/${token}`, expiresInSeconds: 600 });
});

export async function buildExport(db: D1Database, orgId: string, kind: string, p: { from?: string; to?: string; month?: string }): Promise<string[][]> {
  const to = p.to ?? todayIST();
  const from = p.from ?? addDays(to, -30);
  const ist = (d: string, endOfDay = false) => new Date(Date.parse(`${d}T00:00:00+05:30`) + (endOfDay ? 86_400_000 : 0)).toISOString();
  const rupees = (v: unknown) => (Number(v ?? 0) / 100).toFixed(2);
  const local = (iso: unknown) => (iso ? new Date(Date.parse(String(iso)) + 5.5 * 3_600_000).toISOString().slice(0, 16).replace('T', ' ') : '');
  switch (kind) {
    case 'enquiries': {
      const r = await all<Record<string, unknown>>(db, 'SELECT e.*, COALESCE(s.name, u.name) AS by_name FROM enquiries e LEFT JOIN staff s ON s.id = e.by_staff_id LEFT JOIN users u ON u.uid = e.by_uid WHERE e.org_id = ? AND e.created_at >= ? AND e.created_at < ? AND e.voided_reason IS NULL ORDER BY e.created_at', orgId, ist(from), ist(to, true));
      return [['When', 'Channel', 'For', 'Outcome', 'Name', 'Phone', 'Date wanted', 'People', 'Rooms', 'Budget (Rs)', 'Follow up', 'Status', 'Taken by', 'Note'],
        ...r.map((e) => [local(e.created_at), String(e.channel), String(e.purpose), String(e.outcome), String(e.name ?? ''), String(e.phone ?? ''), String(e.for_date ?? ''), String(e.party_size ?? ''), String(e.rooms_wanted ?? ''), e.budget_paise ? rupees(e.budget_paise) : '', String(e.follow_up_on ?? ''), String(e.status), String(e.by_name ?? ''), String(e.note ?? '')])];
    }
    case 'stays': {
      const r = await all<Record<string, unknown>>(db, 'SELECT s.*, r.number FROM stays s JOIN rooms r ON r.id = s.room_id WHERE s.org_id = ? AND s.check_in BETWEEN ? AND ? ORDER BY s.check_in', orgId, from, to);
      return [['Room', 'Guest', 'Phone', 'Check-in', 'Check-out', 'Adults', 'Meal plan', 'Rate (Rs)', 'GST %', 'Source', 'Nationality', 'Status', 'Invoice'],
        ...r.map((s) => [String(s.number), String(s.guest_name), String(s.guest_phone ?? ''), String(s.check_in), String(s.check_out), String(s.adults ?? 1), String(s.meal_plan ?? 'EP'), rupees(s.rate_paise), String(s.gst_percent), String(s.source ?? ''), String(s.nationality ?? ''), String(s.cancel_reason === 'no_show' ? 'no-show' : s.status), String(s.invoice_no ?? '')])];
    }
    case 'staff': {
      const r = await all<Record<string, unknown>>(db, 'SELECT * FROM staff WHERE org_id = ? ORDER BY active DESC, name', orgId);
      return [['Name', 'Phone', 'Job', 'Department', 'Assignment', 'Pay type', 'Pay (Rs)', 'Joined on', 'Active'], ...r.map((s) => [String(s.name), String(s.phone ?? ''), String(s.title), String(s.department ?? ''), String(s.assignment ?? ''), String(s.pay_type), rupees(s.rate_paise), String(s.joined_on ?? ''), s.active === 1 ? 'yes' : 'no'])];
    }
    case 'stock': {
      const [items, places, outlets] = await Promise.all([
        all<{ id: string; name: string; unit: string; category: string; cost_paise: number }>(db, 'SELECT id, name, unit, category, cost_paise FROM items WHERE org_id = ? AND active = 1 ORDER BY category, name', orgId),
        all<{ item_id: string; loc: string | null; q: number }>(db, 'SELECT item_id, location_id AS loc, SUM(qty) AS q FROM stock_moves WHERE org_id = ? GROUP BY item_id, location_id', orgId),
        all<{ id: string; name: string }>(db, 'SELECT DISTINCT o.id, o.name FROM outlets o JOIN stock_moves m ON m.location_id = o.id WHERE o.org_id = ?', orgId),
      ]);
      return [['Item', 'Category', 'Unit', 'Main store', ...outlets.map((o) => o.name), 'Total', 'Value (Rs)'],
        ...items.map((i) => {
          const q = (loc: string | null) => Math.round((places.find((p) => p.item_id === i.id && p.loc === loc)?.q ?? 0) * 1000) / 1000;
          const total = places.filter((p) => p.item_id === i.id).reduce((s, p) => s + p.q, 0);
          return [i.name, i.category, i.unit, String(q(null)), ...outlets.map((o) => String(q(o.id))), String(Math.round(total * 1000) / 1000), rupees(Math.round(total * i.cost_paise))];
        })];
    }
    case 'expenses': {
      const r = await all<Record<string, unknown>>(db, 'SELECT e.*, u.name AS by_name FROM expenses e LEFT JOIN users u ON u.uid = e.by_uid WHERE e.org_id = ? AND e.spent_on BETWEEN ? AND ? ORDER BY e.spent_on', orgId, from, to);
      return [['Date', 'Category', 'Amount (Rs)', 'Paid to', 'Method', 'Status', 'By', 'Note'], ...r.map((e) => [String(e.spent_on), String(e.category), rupees(e.amount_paise), String(e.paid_to), String(e.method), String(e.status), String(e.by_name ?? ''), String(e.note)])];
    }
    case 'revenue': {
      const [rooms, fnb, banquet] = await Promise.all([
        all<{ d: string; v: number }>(db, "SELECT n.night AS d, SUM(s.rate_paise) AS v FROM room_nights n JOIN stays s ON s.id = n.stay_id WHERE n.org_id = ? AND n.night BETWEEN ? AND ? AND s.status IN ('in', 'out') GROUP BY n.night", orgId, from, to),
        all<{ d: string; v: number }>(db, "SELECT substr(datetime(o.closed_at, '+330 minutes'), 1, 10) AS d, SUM((SELECT COALESCE(SUM(l.qty * l.price_paise), 0) FROM order_lines l WHERE l.order_id = o.id) - o.discount_paise) AS v FROM orders o WHERE o.org_id = ? AND o.status = 'paid' AND o.closed_at >= ? AND o.closed_at < ? GROUP BY 1", orgId, ist(from), ist(to, true)),
        all<{ d: string; v: number }>(db, 'SELECT paid_on AS d, SUM(amount_paise) AS v FROM payments WHERE org_id = ? AND paid_on BETWEEN ? AND ? GROUP BY paid_on', orgId, from, to),
      ]);
      const out: string[][] = [['Date', 'Rooms (Rs)', 'Restaurant & cafe (Rs)', 'Banquet received (Rs)', 'Total (Rs)']];
      for (let d = from; d <= to; d = addDays(d, 1)) {
        const a = rooms.find((x) => x.d === d)?.v ?? 0;
        const b = fnb.find((x) => x.d === d)?.v ?? 0;
        const e = banquet.find((x) => x.d === d)?.v ?? 0;
        out.push([d, rupees(a), rupees(b), rupees(e), rupees(a + b + e)]);
      }
      return out;
    }
    case 'payroll': {
      const month = p.month ?? todayIST().slice(0, 7);
      return payrollTable((await payrollFor(db, orgId, month)).rows).map((r) => r.map(String));
    }
    case 'gst': {
      const month = p.month ?? todayIST().slice(0, 7);
      const { from: f, to: t } = monthRange(month);
      const r = await all<Record<string, unknown>>(db, "SELECT s.invoice_no, s.checked_out_at, s.guest_name, a.name AS company, a.gstin, s.check_in, s.check_out, s.rate_paise, s.gst_percent, (SELECT COALESCE(SUM(amount_paise), 0) FROM folio_charges c WHERE c.stay_id = s.id AND c.voided_reason IS NULL) AS extras FROM stays s LEFT JOIN accounts a ON a.id = s.account_id WHERE s.org_id = ? AND s.status = 'out' AND s.checked_out_at >= ? AND s.checked_out_at < ? ORDER BY s.checked_out_at", orgId, ist(f), ist(t, true));
      return [['Invoice', 'Date', 'Guest', 'Company', 'Company GSTIN', 'Nights', 'Room rate (Rs)', 'Room GST %', 'Room taxable (Rs)', 'Other charges (Rs)'],
        ...r.map((s) => {
          const n = Math.round((Date.parse(String(s.check_out)) - Date.parse(String(s.check_in))) / 86_400_000);
          return [String(s.invoice_no ?? ''), local(s.checked_out_at).slice(0, 10), String(s.guest_name), String(s.company ?? ''), String(s.gstin ?? ''), String(n), rupees(s.rate_paise), String(s.gst_percent), rupees(n * Number(s.rate_paise)), rupees(s.extras)];
        })];
    }
    case 'leads': {
      const r = await all<Record<string, unknown>>(db, 'SELECT * FROM leads WHERE org_id = ? AND created_at >= ? ORDER BY created_at', orgId, ist(from));
      return [['Created', 'Name', 'Phone', 'Source', 'Event', 'Event date', 'Guests', 'Budget (Rs)', 'Stage'], ...r.map((l) => [local(l.created_at), String(l.name), String(l.phone), String(l.source), String(l.event_type), String(l.event_date ?? ''), String(l.guests ?? ''), l.budget_paise ? rupees(l.budget_paise) : '', String(l.stage)])];
    }
  }
  throw new ApiError(404, 'not_found', 'Unknown export.');
}

/** Public download (the one-time token is the only key). */
export const download = new Hono<AppEnv>();
download.get('/:token', async (c) => {
  const db = c.env.DB;
  const hash = await sha256(c.req.param('token'));
  const t = await first<{ org_id: string; uid: string; kind: string; params_json: string; expires_at: string; used_at: string | null }>(db, 'SELECT org_id, uid, kind, params_json, expires_at, used_at FROM export_tokens WHERE token_hash = ?', hash);
  if (!t || t.used_at || t.expires_at < nowIso()) return c.text('This download link has expired. Ask for a new one in the app.', 410);
  // The person must still be on the team.
  if (!(await first(db, 'SELECT 1 AS x FROM members WHERE org_id = ? AND uid = ?', t.org_id, t.uid))) return c.text('Access removed.', 403);
  const claim = await db.prepare('UPDATE export_tokens SET used_at = ? WHERE token_hash = ? AND used_at IS NULL').bind(nowIso(), hash).run();
  if (!claim.meta.changes) return c.text('This download link was already used. Ask for a new one in the app.', 410);
  const rows = await buildExport(db, t.org_id, t.kind, JSON.parse(t.params_json));
  await audit(db, { orgId: t.org_id, uid: t.uid, action: 'export', entity: t.kind, summary: `Downloaded ${EXPORTS[t.kind]?.title ?? t.kind} to Excel (${rows.length - 1} rows)` }).run();
  const name = `atithiflow-${t.kind}-${todayIST()}.csv`;
  return new Response(`\uFEFF${toCsv(rows)}`, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${name}"`, 'cache-control': 'no-store' } });
});
