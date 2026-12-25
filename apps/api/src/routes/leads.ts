import { Hono } from 'hono';
import { LEAD_STAGES, LeadInput, LeadUpdate, parseEnquiry, scoreLead, todayIST, type Lead } from '@atithi/shared';
import { z } from 'zod';
import type { AppEnv } from '../env';
import { all, audit, first, newId, nowIso } from '../lib/db';
import { notFound, parse, parsePatch, warnUnless } from '../lib/errors';
import { requireOrg, requirePerm } from '../middleware/auth';

export const leads = new Hono<AppEnv>();
leads.use('*', requireOrg, requirePerm('crm.manage'));

export function leadRow(r: Record<string, unknown>): Lead {
  return {
    id: String(r.id), orgId: String(r.org_id), name: String(r.name), phone: String(r.phone),
    source: r.source as Lead['source'], eventType: r.event_type as Lead['eventType'],
    eventDate: (r.event_date as string) ?? undefined, slot: (r.slot as Lead['slot']) ?? undefined,
    spaceId: (r.space_id as string) ?? undefined, guests: (r.guests as number) ?? undefined,
    budgetPaise: (r.budget_paise as number) ?? undefined, dateFlexible: r.date_flexible === 1,
    notes: String(r.notes ?? ''), stage: r.stage as Lead['stage'], lostReason: (r.lost_reason as string) ?? undefined,
    firstResponseMinutes: (r.first_response_minutes as number) ?? undefined, siteVisitDone: r.site_visit_done === 1,
    createdAt: String(r.created_at), updatedAt: String(r.updated_at),
  };
}

async function withScores(db: D1Database, orgId: string, rows: Lead[]) {
  const spaces = await all<{ id: string; base_plate_paise: number }>(db, 'SELECT id, base_plate_paise FROM spaces WHERE org_id = ?', orgId);
  const rate = new Map(spaces.map((s) => [s.id, s.base_plate_paise]));
  const fallback = spaces.length ? Math.min(...spaces.map((s) => s.base_plate_paise)) : undefined;
  const today = todayIST();
  return rows.map((l) => ({ ...l, score: scoreLead(l, (l.spaceId && rate.get(l.spaceId)) || fallback, today) }));
}

leads.get('/', async (c) => {
  const stage = c.req.query('stage');
  const q = c.req.query('q')?.trim();
  const args: unknown[] = [c.get('orgId')];
  let sql = 'SELECT * FROM leads WHERE org_id = ?';
  if (stage === 'open') sql += " AND stage NOT IN ('won', 'lost')";
  else if (stage && (LEAD_STAGES as readonly string[]).includes(stage)) {
    sql += ' AND stage = ?';
    args.push(stage);
  }
  if (q) {
    sql += ' AND (name LIKE ? OR phone LIKE ?)';
    // People paste numbers with +91 and spaces.
    const digits = q.replace(/\D/g, '');
    args.push(`%${q}%`, `%${digits.length >= 4 ? digits.slice(-10) : q}%`);
  }
  sql += ' ORDER BY updated_at DESC LIMIT 300';
  const rows = (await all<Record<string, unknown>>(c.env.DB, sql, ...args)).map(leadRow);
  return c.json({ leads: await withScores(c.env.DB, c.get('orgId'), rows) });
});

leads.get('/:id', async (c) => {
  const r = await first<Record<string, unknown>>(c.env.DB, 'SELECT * FROM leads WHERE id = ? AND org_id = ?', c.req.param('id'), c.get('orgId'));
  if (!r) throw notFound('Lead');
  const [lead] = await withScores(c.env.DB, c.get('orgId'), [leadRow(r)]);
  const bookings = await all(c.env.DB, 'SELECT id, date, slot, status, title FROM bookings WHERE lead_id = ? AND org_id = ? ORDER BY date', c.req.param('id'), c.get('orgId'));
  return c.json({ lead, bookings });
});

/** Turns a pasted WhatsApp/Instagram message into form fields (nothing is saved). */
leads.post('/parse', async (c) => {
  const { text } = parse(z.object({ text: z.string().min(5).max(4000) }), await c.req.json());
  return c.json({ parsed: parseEnquiry(text, todayIST()) });
});

leads.post('/', async (c) => {
  const raw: unknown = await c.req.json();
  const b = parse(LeadInput, raw);
  const same = await first<{ id: string; name: string; stage: string }>(c.env.DB, "SELECT id, name, stage FROM leads WHERE org_id = ? AND phone = ? AND stage NOT IN ('won', 'lost') AND event_type = ? ORDER BY updated_at DESC LIMIT 1", c.get('orgId'), b.phone, b.eventType);
  if (same) warnUnless(raw, 'duplicate_lead', `${same.name} is already in your leads with this number.`, { leadId: same.id });
  if (b.spaceId && !(await first(c.env.DB, 'SELECT 1 AS x FROM spaces WHERE id = ? AND org_id = ?', b.spaceId, c.get('orgId')))) throw notFound('Hall');
  const id = newId('ld');
  const at = nowIso();
  await c.env.DB.prepare(
    'INSERT INTO leads (id, org_id, name, phone, source, event_type, event_date, slot, space_id, guests, budget_paise, date_flexible, notes, stage, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  ).bind(id, c.get('orgId'), b.name, b.phone, b.source, b.eventType, b.eventDate ?? null, b.slot ?? null, b.spaceId ?? null, b.guests ?? null, b.budgetPaise ?? null, b.dateFlexible ? 1 : 0, b.notes, 'new', c.get('caller').uid, at, at).run();
  return c.json({ id }, 201);
});

leads.patch('/:id', async (c) => {
  const b = parsePatch(LeadUpdate, await c.req.json());
  const cur = await first<Record<string, unknown>>(c.env.DB, 'SELECT name, stage, created_at, first_response_minutes FROM leads WHERE id = ? AND org_id = ?', c.req.param('id'), c.get('orgId'));
  if (!cur) throw notFound('Lead');
  const cols: Record<string, unknown> = {
    name: b.name, phone: b.phone, source: b.source, event_type: b.eventType, event_date: b.eventDate, slot: b.slot,
    space_id: b.spaceId, guests: b.guests, budget_paise: b.budgetPaise, notes: b.notes, stage: b.stage,
    lost_reason: b.stage === 'lost' ? (b.lostReason ?? 'Not given') : b.lostReason,
    date_flexible: b.dateFlexible === undefined ? undefined : b.dateFlexible ? 1 : 0,
  };
  // First move out of "new" = first response time (feeds the lead score).
  if (b.stage && b.stage !== 'new' && cur.stage === 'new' && (cur.first_response_minutes ?? null) === null) {
    cols.first_response_minutes = Math.max(0, Math.round((Date.now() - Date.parse(String(cur.created_at))) / 60_000));
  }
  if (b.stage === 'site_visit' || b.stage === 'tasting' || b.stage === 'hold') cols.site_visit_done = 1;
  cols.updated_at = nowIso();
  const set = Object.entries(cols).filter(([, v]) => v !== undefined);
  await c.env.DB.prepare(`UPDATE leads SET ${set.map(([k]) => `${k} = ?`).join(', ')} WHERE id = ? AND org_id = ?`).bind(...set.map(([, v]) => v), c.req.param('id'), c.get('orgId')).run();
  if (b.stage && b.stage !== cur.stage) await audit(c.env.DB, { orgId: c.get('orgId'), uid: c.get('caller').uid, action: 'lead_stage', entity: 'lead', entityId: c.req.param('id'), summary: `${String(cur.name)}: ${String(cur.stage).replace('_', ' ')} → ${b.stage.replace('_', ' ')}` }).run();
  return c.json({ ok: true });
});
