import { first } from './db';

/**
 * Where an outlet's stock lives: its own store, or the store of the outlet it shares a kitchen with
 * (followed up to 3 steps). `null` is the main store.
 */
export async function stockLocation(db: D1Database, orgId: string, outletId: string | null | undefined): Promise<string | null> {
  let cur = outletId ?? null;
  for (let i = 0; cur && i < 3; i++) {
    const o = await first<{ shares_with: string | null }>(db, 'SELECT shares_with FROM outlets WHERE id = ? AND org_id = ?', cur, orgId);
    if (!o) return null;
    if (!o.shares_with) return cur;
    cur = o.shares_with;
  }
  return cur;
}

/**
 * The store that sales from this outlet should come out of. An outlet only has a store of its own
 * once stock has been sent to it; until then everything comes out of the main store.
 */
export async function issueLocation(db: D1Database, orgId: string, outletId: string | null | undefined): Promise<string | null> {
  const loc = await stockLocation(db, orgId, outletId);
  if (!loc) return null;
  const used = await first(db, 'SELECT 1 AS x FROM stock_moves WHERE org_id = ? AND location_id = ? LIMIT 1', orgId, loc);
  return used ? loc : null;
}
