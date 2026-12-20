import { Hono } from 'hono';
import { z } from 'zod';
import { AiKeyInput, AiSettingsInput } from '@atithi/shared';
import type { AppEnv } from '../env';
import { all, audit, first, newId, nowIso, randomToken, sha256 } from '../lib/db';
import { ApiError, notFound, parse } from '../lib/errors';
import { internalCallers, requireOrg } from '../middleware/auth';

/**
 * Connect Claude or ChatGPT to the property (owner only), read-only.
 *
 *  - The owner switches AI access on and makes a key in the app. The key is shown once.
 *  - Claude / ChatGPT add the connector by URL (…/mcp). They sign in through our small OAuth page,
 *    where the owner pastes the key; or, where the AI app allows it, the key is sent as a header.
 *  - Every question the AI asks is written to the activity feed. Guest names and phone numbers are
 *    hidden unless the owner turns on "share guest details". Switching access off or revoking the key
 *    stops it at once.
 *  - It uses the same read endpoints as the app, so it can never see more than the owner can.
 */

// ── Owner settings in the app ─────────────────────────────────────────────
export const ai = new Hono<AppEnv>();
ai.use('*', requireOrg, async (c, next) => {
  if (c.get('role') !== 'owner') throw new ApiError(403, 'forbidden', 'Only the owner can connect AI apps.');
  await next();
});

ai.get('/', async (c) => {
  const db = c.env.DB;
  const org = await first<{ ai_access: number; ai_share_personal: number }>(db, 'SELECT ai_access, ai_share_personal FROM orgs WHERE id = ?', c.get('orgId'));
  const keys = await all(db, 'SELECT id, name, prefix, created_at AS createdAt, last_used_at AS lastUsedAt FROM ai_keys WHERE org_id = ? AND revoked_at IS NULL ORDER BY created_at DESC', c.get('orgId'));
  const log = await all(db, "SELECT at, summary FROM audit_log WHERE org_id = ? AND action = 'ai_query' ORDER BY at DESC LIMIT 30", c.get('orgId'));
  return c.json({ enabled: org?.ai_access === 1, sharePersonal: org?.ai_share_personal === 1, keys, log, mcpUrl: `${new URL(c.req.url).origin}/mcp` });
});

ai.patch('/', async (c) => {
  const b = parse(AiSettingsInput, await c.req.json());
  const db = c.env.DB;
  const stmts = [];
  if (b.enabled !== undefined) stmts.push(db.prepare('UPDATE orgs SET ai_access = ? WHERE id = ?').bind(b.enabled ? 1 : 0, c.get('orgId')));
  if (b.sharePersonal !== undefined) stmts.push(db.prepare('UPDATE orgs SET ai_share_personal = ? WHERE id = ?').bind(b.sharePersonal ? 1 : 0, c.get('orgId')));
  if (b.enabled === false) stmts.push(db.prepare('DELETE FROM ai_tokens WHERE key_id IN (SELECT id FROM ai_keys WHERE org_id = ?)').bind(c.get('orgId')));
  stmts.push(audit(db, { orgId: c.get('orgId'), uid: c.get('caller').uid, action: 'ai_settings', entity: 'org', summary: b.enabled === false ? 'Switched AI access off' : b.enabled ? 'Switched AI access on' : `AI guest details ${b.sharePersonal ? 'shared' : 'hidden'}` }));
  await db.batch(stmts);
  return c.json({ ok: true });
});

ai.post('/keys', async (c) => {
  const { name } = parse(AiKeyInput, await c.req.json());
  const key = `afk_${randomToken(24)}`;
  const id = newId('aik');
  await c.env.DB.batch([
    c.env.DB.prepare('INSERT INTO ai_keys (id, org_id, uid, name, prefix, key_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(id, c.get('orgId'), c.get('caller').uid, name, key.slice(0, 8), await sha256(key), nowIso()),
    audit(c.env.DB, { orgId: c.get('orgId'), uid: c.get('caller').uid, action: 'ai_key', entity: 'ai_key', entityId: id, summary: `Made an AI key "${name}"` }),
  ]);
  return c.json({ id, key, note: 'Copy this key now. It will not be shown again.' }, 201);
});

ai.delete('/keys/:id', async (c) => {
  const db = c.env.DB;
  const r = await db.batch([
    db.prepare('UPDATE ai_keys SET revoked_at = ? WHERE id = ? AND org_id = ? AND revoked_at IS NULL').bind(nowIso(), c.req.param('id'), c.get('orgId')),
    db.prepare('DELETE FROM ai_tokens WHERE key_id = ?').bind(c.req.param('id')),
    audit(db, { orgId: c.get('orgId'), uid: c.get('caller').uid, action: 'ai_revoke', entity: 'ai_key', entityId: c.req.param('id'), summary: 'Revoked an AI key' }),
  ]);
  if (!r[0]!.meta.changes) throw notFound('Key');
  return c.json({ ok: true });
});

// ── Who is calling the MCP endpoint ───────────────────────────────────────
interface AiCaller { keyId: string; orgId: string; uid: string; sharePersonal: boolean }

async function resolve(db: D1Database, bearer: string | undefined): Promise<AiCaller | null> {
  if (!bearer) return null;
  const hash = await sha256(bearer);
  let keyId: string | undefined;
  if (bearer.startsWith('afk_')) keyId = (await first<{ id: string }>(db, 'SELECT id FROM ai_keys WHERE key_hash = ? AND revoked_at IS NULL', hash))?.id;
  else keyId = (await first<{ key_id: string }>(db, "SELECT key_id FROM ai_tokens WHERE token_hash = ? AND kind = 'access' AND expires_at > ?", hash, nowIso()))?.key_id;
  if (!keyId) return null;
  const k = await first<{ id: string; org_id: string; uid: string; ai_access: number; ai_share_personal: number; role: string | null }>(db,
    'SELECT k.id, k.org_id, k.uid, o.ai_access, o.ai_share_personal, m.role FROM ai_keys k JOIN orgs o ON o.id = k.org_id LEFT JOIN members m ON m.org_id = k.org_id AND m.uid = k.uid WHERE k.id = ? AND k.revoked_at IS NULL', keyId);
  // Access stops the moment the owner switches it off, revokes the key, or stops being an owner.
  if (!k || k.ai_access !== 1 || k.role !== 'owner') return null;
  return { keyId: k.id, orgId: k.org_id, uid: k.uid, sharePersonal: k.ai_share_personal === 1 };
}

const PERSONAL = new Set(['guestName', 'guestPhone', 'phone', 'guest', 'idNumber', 'address', 'email', 'gstin']);
/** Hides guest names and numbers: "Rahul Sharma" → "R•••", "9876543210" → "98••••••10". */
export function maskPersonal(v: unknown, key = ''): unknown {
  if (Array.isArray(v)) return v.map((x) => maskPersonal(x, key));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, maskPersonal(x, k)]));
  if (typeof v === 'string' && v && PERSONAL.has(key)) return /^\d{10}$/.test(v) ? `${v.slice(0, 2)}••••••${v.slice(-2)}` : `${v[0]}•••`;
  return v;
}

// ── MCP tools: thin wrappers over the app's own read endpoints ────────────
type Args = Record<string, unknown>;
const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const ym = z.string().regex(/^\d{4}-\d{2}$/);
const TOOLS: { name: string; title: string; description: string; inputSchema: object; path: (a: Args) => string }[] = [
  { name: 'get_overview', title: 'Property overview', description: "Today's command centre: rooms occupied, arrivals and departures, money today and this month against target, each outlet's sales, staff present by department, stock, pending approvals, open repair tickets, enquiries, alerts and no-show risks.", inputSchema: { type: 'object', properties: {} }, path: () => '/v1/command' },
  { name: 'get_revenue_by_day', title: 'Revenue by day', description: 'Revenue per day for the last N days (7–90), split into rooms, restaurant/cafe, and banquet payments received, with rooms sold.', inputSchema: { type: 'object', properties: { days: { type: 'integer', minimum: 7, maximum: 90, default: 30 } } }, path: (a) => `/v1/command/daily?days=${Number(a.days ?? 30)}` },
  { name: 'get_occupancy_forecast', title: 'Occupancy forecast and room rates', description: 'Expected room occupancy for the next 14 nights with the reasons, and a suggested rate per room type for each night.', inputSchema: { type: 'object', properties: {} }, path: () => '/v1/command/forecast' },
  { name: 'get_enquiry_stats', title: 'Enquiry and call statistics', description: 'Enquiries between two dates: by purpose (room, wedding, restaurant…), channel, outcome and staff member; conversion; demand turned away (no rooms/dates free); reasons people did not book; busy hours (weekday × hour, IST); follow-ups kept on time.', inputSchema: { type: 'object', properties: { from: { type: 'string', description: 'YYYY-MM-DD' }, to: { type: 'string', description: 'YYYY-MM-DD' } } }, path: (a) => `/v1/enquiries/stats?${new URLSearchParams({ ...(a.from ? { from: ymd.parse(a.from) } : {}), ...(a.to ? { to: ymd.parse(a.to) } : {}) })}` },
  { name: 'get_rooms_status', title: 'Rooms and housekeeping', description: 'Every room with its housekeeping status (clean, dirty, cleaning, inspected, out of order) and whether it is occupied, arriving, departing or vacant today.', inputSchema: { type: 'object', properties: {} }, path: () => '/v1/hotel/housekeeping' },
  { name: 'get_staff_board', title: 'Staff board', description: 'Who is in today, by department, with assignments, shifts, open tasks, and last-30-day attendance, tasks done and enquiries logged per person.', inputSchema: { type: 'object', properties: {} }, path: () => '/v1/team/board' },
  { name: 'get_stock_by_place', title: 'Stock by store', description: 'Stock value, item count and 30-day wastage for the main store and each outlet store.', inputSchema: { type: 'object', properties: {} }, path: () => '/v1/stock/locations' },
  { name: 'get_reorder_list', title: 'What to buy', description: 'Items running low with suggested quantities, allowing for upcoming events.', inputSchema: { type: 'object', properties: {} }, path: () => '/v1/insights/demand' },
  { name: 'get_gst_report', title: 'GST summary', description: 'GST for a month: room invoices by GST rate, restaurant and cafe sales, taxable value, CGST and SGST. For checking with the accountant.', inputSchema: { type: 'object', properties: { month: { type: 'string', description: 'YYYY-MM' } } }, path: (a) => `/v1/command/gst${a.month ? `?month=${ym.parse(a.month)}` : ''}` },
  { name: 'get_budget_vs_actual', title: 'Budget vs actual', description: "A month's revenue against the target, each outlet against its target, and petty-cash spending by category.", inputSchema: { type: 'object', properties: { month: { type: 'string', description: 'YYYY-MM' } } }, path: (a) => `/v1/command/budget${a.month ? `?month=${ym.parse(a.month)}` : ''}` },
  { name: 'get_day_summary', title: 'Day summary', description: 'One day in figures (the night audit): rooms sold, occupancy, ADR, RevPAR, outlet sales, money collected, petty cash, cash expected, guests not arrived or not checked out.', inputSchema: { type: 'object', properties: { date: { type: 'string', description: 'YYYY-MM-DD, default today' } } }, path: (a) => `/v1/command/day${a.date ? `?date=${ymd.parse(a.date)}` : ''}` },
  { name: 'get_guest_feedback', title: 'Guest feedback', description: 'Ratings and comments guests left through the feedback QR code, with the average.', inputSchema: { type: 'object', properties: {} }, path: () => '/v1/hotel/feedback' },
  { name: 'get_pending_approvals', title: 'Pending approvals', description: 'Requests waiting for the owner: discounts, petty cash, leave, salary advances, purchase orders, and people asking to join.', inputSchema: { type: 'object', properties: {} }, path: () => '/v1/team/approvals' },
  { name: 'get_recent_activity', title: 'Recent activity', description: 'The latest 60 things that happened (bookings, check-ins, approvals, stock moves…), newest first.', inputSchema: { type: 'object', properties: {} }, path: () => '/v1/team/activity' },
  { name: 'get_banquet_pipeline', title: 'Banquet pipeline', description: 'Upcoming events this week, open leads, money due and overdue.', inputSchema: { type: 'object', properties: {} }, path: () => '/v1/dashboard' },
];

let appRef: { fetch: (req: Request, env: AppEnv['Bindings']) => Response | Promise<Response> } | null = null;
/** Set once by createApp so tools can call the app's own endpoints in-process. */
export const setInternalApp = (a: typeof appRef) => {
  appRef = a;
};

async function runTool(env: AppEnv['Bindings'], who: AiCaller, name: string, args: Args) {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool || !appRef) throw new RpcError(-32602, `Unknown tool: ${name}`);
  let path: string;
  try {
    path = tool.path(args ?? {});
  } catch {
    return { isError: true, content: [{ type: 'text', text: 'Dates must be YYYY-MM-DD and months YYYY-MM.' }] };
  }
  const req = new Request(`https://internal${path}`, { headers: { 'x-org-id': who.orgId } });
  internalCallers.set(req, { uid: who.uid });
  const res = await appRef.fetch(req, env);
  const data = (await res.json()) as unknown;
  await Promise.all([
    audit(env.DB, { orgId: who.orgId, uid: who.uid, action: 'ai_query', entity: 'ai', entityId: who.keyId, summary: `AI read: ${tool.title}` }).run(),
    env.DB.prepare('UPDATE ai_keys SET last_used_at = ? WHERE id = ?').bind(nowIso(), who.keyId).run(),
  ]);
  if (!res.ok) return { isError: true, content: [{ type: 'text', text: JSON.stringify(data) }] };
  const out = who.sharePersonal ? data : maskPersonal(data);
  return { content: [{ type: 'text', text: JSON.stringify(out) }], structuredContent: out };
}

class RpcError extends Error {
  constructor(public code: number, message: string) {
    super(message);
  }
}

const PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26'];

// ── MCP endpoint (Streamable HTTP, JSON responses) + OAuth 2.1 ────────────
export const mcp = new Hono<AppEnv>();

const origin = (url: string) => new URL(url).origin;
const unauthorized = (url: string) =>
  new Response(JSON.stringify({ error: 'unauthorized', error_description: 'Connect with your AtithiFlow AI key.' }), {
    status: 401,
    headers: { 'content-type': 'application/json', 'www-authenticate': `Bearer resource_metadata="${origin(url)}/.well-known/oauth-protected-resource"` },
  });

mcp.get('/mcp', (c) => c.json({ error: 'Use POST for MCP messages.' }, 405));
mcp.delete('/mcp', (c) => c.body(null, 405));

mcp.post('/mcp', async (c) => {
  const bearer = /^Bearer\s+(\S+)$/i.exec(c.req.header('authorization') ?? '')?.[1] ?? c.req.header('x-api-key');
  const who = await resolve(c.env.DB, bearer);
  if (!who) return unauthorized(c.req.url);
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, 400);
  }
  const handle = async (m: { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> }) => {
    const id = m.id ?? null;
    if (m.id === undefined) return null; // notifications (e.g. notifications/initialized) get no reply
    try {
      switch (m.method) {
        case 'initialize': {
          const asked = String(m.params?.protocolVersion ?? '');
          const org = await first<{ name: string }>(c.env.DB, 'SELECT name FROM orgs WHERE id = ?', who.orgId);
          return {
            jsonrpc: '2.0', id,
            result: {
              protocolVersion: PROTOCOLS.includes(asked) ? asked : PROTOCOLS[0],
              capabilities: { tools: { listChanged: false } },
              serverInfo: { name: 'atithiflow', title: 'AtithiFlow', version: '3.0.0' },
              instructions: `Read-only data for ${org?.name ?? 'the property'}, an Indian hotel / banquet / cafe business. Money is in paise (divide by 100 for rupees). Dates are IST. Start with get_overview. ${who.sharePersonal ? '' : 'Guest names and phone numbers are hidden by the owner.'}`,
            },
          };
        }
        case 'ping':
          return { jsonrpc: '2.0', id, result: {} };
        case 'tools/list':
          return { jsonrpc: '2.0', id, result: { tools: TOOLS.map((t) => ({ name: t.name, title: t.title, description: t.description, inputSchema: t.inputSchema, annotations: { readOnlyHint: true, openWorldHint: false } })) } };
        case 'tools/call':
          return { jsonrpc: '2.0', id, result: await runTool(c.env, who, String(m.params?.name ?? ''), (m.params?.arguments as Args) ?? {}) };
        default:
          throw new RpcError(-32601, `Method not found: ${m.method}`);
      }
    } catch (e) {
      const err = e instanceof RpcError ? e : new RpcError(-32603, 'Internal error');
      return { jsonrpc: '2.0', id, error: { code: err.code, message: err.message } };
    }
  };
  if (Array.isArray(body)) {
    const out = (await Promise.all(body.map(handle))).filter(Boolean);
    return out.length ? c.json(out) : c.body(null, 202);
  }
  const out = await handle(body as never);
  return out ? c.json(out) : c.body(null, 202);
});

mcp.get('/.well-known/oauth-protected-resource', (c) => c.json({ resource: `${origin(c.req.url)}/mcp`, authorization_servers: [origin(c.req.url)], bearer_methods_supported: ['header'], resource_name: 'AtithiFlow' }));
mcp.get('/.well-known/oauth-protected-resource/mcp', (c) => c.json({ resource: `${origin(c.req.url)}/mcp`, authorization_servers: [origin(c.req.url)], bearer_methods_supported: ['header'], resource_name: 'AtithiFlow' }));
mcp.get('/.well-known/oauth-authorization-server', (c) => {
  const o = origin(c.req.url);
  return c.json({
    issuer: o, authorization_endpoint: `${o}/oauth/authorize`, token_endpoint: `${o}/oauth/token`, registration_endpoint: `${o}/oauth/register`,
    response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'], code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'], scopes_supported: ['read', 'offline_access'],
  });
});

const okRedirect = (u: string) => {
  try {
    const x = new URL(u);
    return x.protocol === 'https:' || x.hostname === 'localhost' || x.hostname === '127.0.0.1';
  } catch {
    return false;
  }
};

/** Dynamic client registration (Claude and ChatGPT register themselves). */
mcp.post('/oauth/register', async (c) => {
  const b = (await c.req.json().catch(() => ({}))) as { redirect_uris?: unknown; client_name?: unknown };
  const uris = Array.isArray(b.redirect_uris) ? b.redirect_uris.filter((u): u is string => typeof u === 'string' && okRedirect(u)).slice(0, 10) : [];
  if (!uris.length) return c.json({ error: 'invalid_redirect_uri' }, 400);
  const clientId = `afc_${randomToken(16)}`;
  await c.env.DB.prepare('INSERT INTO ai_clients (client_id, name, redirect_uris_json, created_at) VALUES (?, ?, ?, ?)').bind(clientId, String(b.client_name ?? '').slice(0, 80), JSON.stringify(uris), nowIso()).run();
  return c.json({ client_id: clientId, client_name: b.client_name ?? '', redirect_uris: uris, token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] }, 201);
});

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);
const authPage = (q: Record<string, string>, error = '') => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Connect AtithiFlow</title>
<style>body{margin:0;background:#F3FAF6;color:#0F172A;font:16px/1.5 system-ui,sans-serif}main{max-width:440px;margin:0 auto;padding:40px 20px}h1{font-size:22px}
.card{background:#fff;border-radius:20px;padding:20px;box-shadow:0 4px 16px rgba(30,136,229,.08);border:1px solid #D6E4F5}input{width:100%;box-sizing:border-box;padding:14px;border:1px solid #D6E4F5;border-radius:14px;font:inherit;margin:8px 0}
button{width:100%;padding:14px;border:0;border-radius:16px;background:#1E88E5;color:#fff;font:600 16px system-ui}.muted{color:#56657A;font-size:14px}.err{background:#FFE4CC;padding:10px 14px;border-radius:12px}</style></head>
<body><main><h1>Connect your property</h1><div class="card"><p class="muted">Paste the AI key from the AtithiFlow app (More → Connect Claude / ChatGPT). The AI app will only be able to <b>read</b> your figures.</p>
${error ? `<p class="err">${esc(error)}</p>` : ''}<form method="post">${Object.entries(q).map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`).join('')}
<input name="ai_key" placeholder="afk_…" autocomplete="off" required><button>Allow read-only access</button></form></div></main></body></html>`;

const AuthQuery = z.object({ client_id: z.string(), redirect_uri: z.string(), code_challenge: z.string().min(43).max(128), code_challenge_method: z.literal('S256').default('S256'), state: z.string().max(500).optional(), response_type: z.literal('code').default('code'), scope: z.string().optional(), resource: z.string().optional() });

async function checkClient(db: D1Database, clientId: string, redirect: string) {
  const cl = await first<{ redirect_uris_json: string }>(db, 'SELECT redirect_uris_json FROM ai_clients WHERE client_id = ?', clientId);
  return !!cl && (JSON.parse(cl.redirect_uris_json) as string[]).includes(redirect);
}

mcp.get('/oauth/authorize', async (c) => {
  const q = AuthQuery.safeParse(c.req.query());
  if (!q.success || !(await checkClient(c.env.DB, q.data.client_id, q.data.redirect_uri))) return c.text('This connection request is not valid. Start again from Claude or ChatGPT.', 400);
  return c.html(authPage(Object.fromEntries(Object.entries(q.data).filter(([, v]) => v !== undefined)) as Record<string, string>));
});

mcp.post('/oauth/authorize', async (c) => {
  const form = Object.fromEntries(Object.entries(await c.req.parseBody()).map(([k, v]) => [k, String(v)]));
  const q = AuthQuery.safeParse(form);
  if (!q.success || !(await checkClient(c.env.DB, q.data.client_id, q.data.redirect_uri))) return c.text('This connection request is not valid. Start again from Claude or ChatGPT.', 400);
  const { ai_key: key, ...rest } = form;
  const who = await resolve(c.env.DB, key?.trim());
  if (!who) return c.html(authPage(rest as Record<string, string>, 'That key does not work. Check that AI access is switched on in the app and the key is not revoked.'), 401);
  const code = randomToken(24);
  await c.env.DB.prepare('INSERT INTO ai_codes (code_hash, key_id, client_id, redirect_uri, challenge, expires_at) VALUES (?, ?, ?, ?, ?, ?)').bind(await sha256(code), who.keyId, q.data.client_id, q.data.redirect_uri, q.data.code_challenge, new Date(Date.now() + 5 * 60_000).toISOString()).run();
  const to = new URL(q.data.redirect_uri);
  to.searchParams.set('code', code);
  if (q.data.state) to.searchParams.set('state', q.data.state);
  return c.redirect(to.toString(), 302);
});

async function s256(verifier: string) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  return btoa(String.fromCharCode(...d)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function issue(db: D1Database, keyId: string, clientId: string) {
  const access = randomToken(32);
  const refresh = randomToken(32);
  const at = nowIso();
  await db.batch([
    db.prepare("INSERT INTO ai_tokens (token_hash, key_id, client_id, kind, expires_at, created_at) VALUES (?, ?, ?, 'access', ?, ?)").bind(await sha256(access), keyId, clientId, new Date(Date.now() + 3_600_000).toISOString(), at),
    db.prepare("INSERT INTO ai_tokens (token_hash, key_id, client_id, kind, expires_at, created_at) VALUES (?, ?, ?, 'refresh', ?, ?)").bind(await sha256(refresh), keyId, clientId, new Date(Date.now() + 30 * 86_400_000).toISOString(), at),
    db.prepare('DELETE FROM ai_tokens WHERE expires_at < ?').bind(at),
  ]);
  return { access_token: access, token_type: 'Bearer', expires_in: 3600, refresh_token: refresh, scope: 'read offline_access' };
}

mcp.post('/oauth/token', async (c) => {
  const ct = c.req.header('content-type') ?? '';
  const f = ct.includes('application/json') ? ((await c.req.json()) as Record<string, string>) : Object.fromEntries(Object.entries(await c.req.parseBody()).map(([k, v]) => [k, String(v)]));
  const db = c.env.DB;
  const bad = (error: string) => c.json({ error }, 400);
  if (f.grant_type === 'authorization_code') {
    const hash = await sha256(f.code ?? '');
    const row = await first<{ key_id: string; client_id: string; redirect_uri: string; challenge: string; expires_at: string }>(db, 'SELECT key_id, client_id, redirect_uri, challenge, expires_at FROM ai_codes WHERE code_hash = ?', hash);
    await db.prepare('DELETE FROM ai_codes WHERE code_hash = ?').bind(hash).run(); // single use
    if (!row || row.expires_at < nowIso() || row.client_id !== f.client_id || row.redirect_uri !== f.redirect_uri) return bad('invalid_grant');
    if (!f.code_verifier || (await s256(f.code_verifier)) !== row.challenge) return bad('invalid_grant');
    return c.json(await issue(db, row.key_id, row.client_id));
  }
  if (f.grant_type === 'refresh_token') {
    const hash = await sha256(f.refresh_token ?? '');
    const row = await first<{ key_id: string; client_id: string }>(db, "SELECT key_id, client_id FROM ai_tokens WHERE token_hash = ? AND kind = 'refresh' AND expires_at > ?", hash, nowIso());
    if (!row || (f.client_id && f.client_id !== row.client_id)) return bad('invalid_grant');
    await db.prepare('DELETE FROM ai_tokens WHERE token_hash = ?').bind(hash).run(); // rotate
    const k = await first(db, 'SELECT 1 AS x FROM ai_keys k JOIN orgs o ON o.id = k.org_id WHERE k.id = ? AND k.revoked_at IS NULL AND o.ai_access = 1', row.key_id);
    if (!k) return bad('invalid_grant');
    return c.json(await issue(db, row.key_id, row.client_id));
  }
  return bad('unsupported_grant_type');
});
