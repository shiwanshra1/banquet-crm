-- Phase 3: property setup, outlets, job roles + join approval, enquiry log, outlet stock,
-- hotel operations (room types, housekeeping, tickets, folio, rate plans, night audit),
-- approvals, staff departments, exports, and the read-only AI connector (MCP).
-- Same rules as before: money in paise, times ISO UTC, dates YYYY-MM-DD (IST). No images anywhere.

-- ── Property profile ───────────────────────────────────────────────────────
ALTER TABLE orgs ADD COLUMN legal_name TEXT;
ALTER TABLE orgs ADD COLUMN address TEXT;
ALTER TABLE orgs ADD COLUMN state TEXT;
ALTER TABLE orgs ADD COLUMN pincode TEXT;
ALTER TABLE orgs ADD COLUMN email TEXT;
ALTER TABLE orgs ADD COLUMN star_rating INTEGER;
ALTER TABLE orgs ADD COLUMN check_in_time TEXT NOT NULL DEFAULT '12:00';
ALTER TABLE orgs ADD COLUMN check_out_time TEXT NOT NULL DEFAULT '11:00';
ALTER TABLE orgs ADD COLUMN join_code TEXT;                         -- permanent property code for join requests
ALTER TABLE orgs ADD COLUMN setup_json TEXT NOT NULL DEFAULT '{}';  -- which setup steps are done
ALTER TABLE orgs ADD COLUMN discount_limit_pct REAL NOT NULL DEFAULT 10;  -- above this, a discount needs approval
ALTER TABLE orgs ADD COLUMN petty_cash_limit_paise INTEGER NOT NULL DEFAULT 200000; -- above ₹2,000 needs approval
ALTER TABLE orgs ADD COLUMN revenue_target_paise INTEGER NOT NULL DEFAULT 0;      -- monthly target
ALTER TABLE orgs ADD COLUMN room_gst_low_pct REAL NOT NULL DEFAULT 5;    -- tariff up to the threshold
ALTER TABLE orgs ADD COLUMN room_gst_high_pct REAL NOT NULL DEFAULT 18;  -- tariff above the threshold
ALTER TABLE orgs ADD COLUMN room_gst_threshold_paise INTEGER NOT NULL DEFAULT 750000;
ALTER TABLE orgs ADD COLUMN meal_cp_paise INTEGER NOT NULL DEFAULT 0;    -- breakfast, per adult per night
ALTER TABLE orgs ADD COLUMN meal_map_paise INTEGER NOT NULL DEFAULT 0;   -- two meals
ALTER TABLE orgs ADD COLUMN meal_ap_paise INTEGER NOT NULL DEFAULT 0;    -- all meals
ALTER TABLE orgs ADD COLUMN invoice_seq INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orgs ADD COLUMN review_url TEXT;                             -- Google review link for happy guests
ALTER TABLE orgs ADD COLUMN ai_access INTEGER NOT NULL DEFAULT 0;        -- owner switched the AI connector on
ALTER TABLE orgs ADD COLUMN ai_share_personal INTEGER NOT NULL DEFAULT 0; -- send guest names/phones to the AI
CREATE UNIQUE INDEX IF NOT EXISTS orgs_join_code ON orgs(join_code) WHERE join_code IS NOT NULL;

-- ── Outlets (departments that sell or keep stock) ──────────────────────────
CREATE TABLE IF NOT EXISTS outlets (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES orgs(id),
  name TEXT NOT NULL,
  type TEXT NOT NULL,              -- rooms, restaurant, cafe, banquet, bar, room_service, spa, laundry, housekeeping
  shares_with TEXT,                -- uses this other outlet's kitchen/store (NULL = its own stock)
  monthly_target_paise INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS outlets_org ON outlets(org_id);

ALTER TABLE cafe_tables ADD COLUMN outlet_id TEXT;
ALTER TABLE menu_items ADD COLUMN outlet_id TEXT;
ALTER TABLE orders ADD COLUMN outlet_id TEXT;
ALTER TABLE orders ADD COLUMN stay_id TEXT;            -- room service / billed to a room
ALTER TABLE orders ADD COLUMN approval_id TEXT;        -- discount above the limit was approved

-- Stock by location: NULL = main store, otherwise the outlet whose store holds it.
ALTER TABLE stock_moves ADD COLUMN location_id TEXT;
ALTER TABLE stock_moves ADD COLUMN transfer_id TEXT;
CREATE INDEX IF NOT EXISTS stock_moves_loc ON stock_moves(org_id, location_id, item_id);

-- ── Team: job roles, custom permissions, outlet scope, join approval ───────
ALTER TABLE members ADD COLUMN perms_json TEXT;        -- NULL = the role's defaults
ALTER TABLE members ADD COLUMN outlets_json TEXT;      -- NULL = all outlets
ALTER TABLE members ADD COLUMN department TEXT;

CREATE TABLE IF NOT EXISTS join_requests (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES orgs(id),
  uid TEXT NOT NULL,
  name TEXT,
  email TEXT,
  requested_role TEXT NOT NULL,
  department TEXT,
  note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  decided_by TEXT,
  decided_at TEXT,
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS join_requests_pending ON join_requests(org_id, uid) WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS preapproved (
  org_id TEXT NOT NULL REFERENCES orgs(id),
  email TEXT NOT NULL,
  role TEXT NOT NULL,
  department TEXT,
  outlets_json TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  used_at TEXT,
  PRIMARY KEY (org_id, email)
);

-- ── Staff: departments, assignments, PIN for shared devices ────────────────
ALTER TABLE staff ADD COLUMN department TEXT NOT NULL DEFAULT '';
ALTER TABLE staff ADD COLUMN outlet_id TEXT;
ALTER TABLE staff ADD COLUMN assignment TEXT NOT NULL DEFAULT '';   -- "Floor 2: rooms 201–210"
ALTER TABLE staff ADD COLUMN pin_hash TEXT;

CREATE TABLE IF NOT EXISTS leave_requests (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES orgs(id),
  staff_id TEXT NOT NULL REFERENCES staff(id),
  from_date TEXT NOT NULL,
  to_date TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'casual',
  reason TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  approval_id TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS salary_advances (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES orgs(id),
  staff_id TEXT NOT NULL REFERENCES staff(id),
  amount_paise INTEGER NOT NULL,
  deduct_month TEXT NOT NULL,          -- YYYY-MM
  note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  approval_id TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS handover_notes (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES orgs(id),
  department TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL,
  cash_paise INTEGER,
  by_uid TEXT NOT NULL,
  by_staff_id TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS handover_org ON handover_notes(org_id, created_at);

-- ── Enquiry & call log ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS enquiries (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES orgs(id),
  channel TEXT NOT NULL,
  purpose TEXT NOT NULL,
  outcome TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  phone TEXT,
  for_date TEXT,                 -- event date / check-in / table date
  for_date_end TEXT,             -- check-out
  party_size INTEGER,            -- guests / people
  rooms_wanted INTEGER,
  budget_paise INTEGER,
  competitor_note TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  follow_up_on TEXT,
  assigned_uid TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  lead_id TEXT,
  stay_id TEXT,
  by_uid TEXT NOT NULL,
  by_staff_id TEXT,              -- who actually took the call on a shared phone (PIN)
  created_at TEXT NOT NULL,
  closed_at TEXT,
  voided_reason TEXT,
  voided_by TEXT
);
CREATE INDEX IF NOT EXISTS enquiries_org_time ON enquiries(org_id, created_at);
CREATE INDEX IF NOT EXISTS enquiries_follow ON enquiries(org_id, status, follow_up_on);
CREATE INDEX IF NOT EXISTS enquiries_phone ON enquiries(org_id, phone);

-- ── Hotel: room types, housekeeping, rate plans, accounts, folio ───────────
CREATE TABLE IF NOT EXISTS room_types (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES orgs(id),
  name TEXT NOT NULL,
  beds TEXT NOT NULL DEFAULT '',
  max_adults INTEGER NOT NULL DEFAULT 2,
  max_children INTEGER NOT NULL DEFAULT 1,
  base_rate_paise INTEGER NOT NULL,
  weekend_rate_paise INTEGER,
  extra_bed_paise INTEGER NOT NULL DEFAULT 0,
  amenities_json TEXT NOT NULL DEFAULT '[]',
  sort INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS room_types_org ON room_types(org_id);

ALTER TABLE rooms ADD COLUMN room_type_id TEXT;
ALTER TABLE rooms ADD COLUMN hk_status TEXT NOT NULL DEFAULT 'clean';   -- clean, dirty, cleaning, inspected, out_of_order
ALTER TABLE rooms ADD COLUMN hk_note TEXT NOT NULL DEFAULT '';
ALTER TABLE rooms ADD COLUMN hk_updated_at TEXT;
ALTER TABLE rooms ADD COLUMN hk_by TEXT;

CREATE TABLE IF NOT EXISTS rate_seasons (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES orgs(id),
  name TEXT NOT NULL,
  from_date TEXT NOT NULL,
  to_date TEXT NOT NULL,           -- inclusive
  room_type_id TEXT,               -- NULL = all room types
  adjust_pct REAL NOT NULL DEFAULT 0,
  fixed_rate_paise INTEGER,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES orgs(id),
  kind TEXT NOT NULL CHECK (kind IN ('corporate', 'agent')),
  name TEXT NOT NULL,
  contact TEXT NOT NULL DEFAULT '',
  phone TEXT,
  gstin TEXT,
  discount_pct REAL NOT NULL DEFAULT 0,
  commission_pct REAL NOT NULL DEFAULT 0,
  credit_limit_paise INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

ALTER TABLE stays ADD COLUMN meal_plan TEXT NOT NULL DEFAULT 'EP';
ALTER TABLE stays ADD COLUMN adults INTEGER NOT NULL DEFAULT 1;
ALTER TABLE stays ADD COLUMN children INTEGER NOT NULL DEFAULT 0;
ALTER TABLE stays ADD COLUMN extra_beds INTEGER NOT NULL DEFAULT 0;
ALTER TABLE stays ADD COLUMN account_id TEXT;
ALTER TABLE stays ADD COLUMN source TEXT NOT NULL DEFAULT 'walk_in';
ALTER TABLE stays ADD COLUMN nationality TEXT NOT NULL DEFAULT 'Indian';
ALTER TABLE stays ADD COLUMN id_type TEXT;
ALTER TABLE stays ADD COLUMN id_number TEXT;
ALTER TABLE stays ADD COLUMN address TEXT;
ALTER TABLE stays ADD COLUMN form_c_done INTEGER NOT NULL DEFAULT 0;
ALTER TABLE stays ADD COLUMN cancel_reason TEXT;          -- 'no_show' or free text
ALTER TABLE stays ADD COLUMN checked_in_at TEXT;
ALTER TABLE stays ADD COLUMN checked_out_at TEXT;
ALTER TABLE stays ADD COLUMN invoice_no TEXT;

CREATE TABLE IF NOT EXISTS folio_charges (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES orgs(id),
  stay_id TEXT NOT NULL REFERENCES stays(id),
  kind TEXT NOT NULL,              -- restaurant, cafe, room_service, laundry, minibar, extra_bed, other, discount
  description TEXT NOT NULL,
  amount_paise INTEGER NOT NULL,   -- before GST; a discount is negative
  gst_percent REAL NOT NULL DEFAULT 5,
  order_id TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  voided_reason TEXT
);
CREATE INDEX IF NOT EXISTS folio_charges_stay ON folio_charges(stay_id);

CREATE TABLE IF NOT EXISTS folio_payments (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES orgs(id),
  stay_id TEXT NOT NULL REFERENCES stays(id),
  amount_paise INTEGER NOT NULL,
  method TEXT NOT NULL,
  reference TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS folio_payments_stay ON folio_payments(stay_id);

-- ── Tickets: maintenance, complaints, incidents, lost & found ──────────────
CREATE TABLE IF NOT EXISTS tickets (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES orgs(id),
  kind TEXT NOT NULL,              -- maintenance, complaint, incident, lost_found
  title TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  room_id TEXT,
  outlet_id TEXT,
  location TEXT NOT NULL DEFAULT '',
  priority TEXT NOT NULL DEFAULT 'normal',
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'done', 'cancelled')),
  assigned_staff_id TEXT,
  room_blocked INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  done_at TEXT,
  done_by TEXT,
  resolution TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS tickets_org ON tickets(org_id, status, created_at);

-- ── Approvals inbox, petty cash ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS approvals (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES orgs(id),
  kind TEXT NOT NULL,              -- discount, petty_cash, leave, advance, purchase_order
  title TEXT NOT NULL,
  amount_paise INTEGER,
  ref_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  requested_by TEXT NOT NULL,
  requested_at TEXT NOT NULL,
  decided_by TEXT,
  decided_at TEXT,
  decision_note TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS approvals_org ON approvals(org_id, status, requested_at);

CREATE TABLE IF NOT EXISTS expenses (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES orgs(id),
  outlet_id TEXT,
  category TEXT NOT NULL,
  amount_paise INTEGER NOT NULL,
  paid_to TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  method TEXT NOT NULL DEFAULT 'cash',
  status TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('pending', 'approved', 'rejected')),
  approval_id TEXT,
  spent_on TEXT NOT NULL,
  by_uid TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS expenses_org ON expenses(org_id, spent_on);

-- ── Night audit / day close ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS day_closes (
  org_id TEXT NOT NULL REFERENCES orgs(id),
  date TEXT NOT NULL,
  summary_json TEXT NOT NULL,
  cash_expected_paise INTEGER NOT NULL DEFAULT 0,
  cash_counted_paise INTEGER,
  note TEXT NOT NULL DEFAULT '',
  closed_by TEXT NOT NULL,
  closed_at TEXT NOT NULL,
  PRIMARY KEY (org_id, date)
);

-- ── Gate register, guest feedback ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS gate_log (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES orgs(id),
  kind TEXT NOT NULL,              -- visitor, vendor, delivery, contractor, interview
  name TEXT NOT NULL,
  phone TEXT,
  purpose TEXT NOT NULL DEFAULT '',
  meeting TEXT NOT NULL DEFAULT '',
  in_at TEXT NOT NULL,
  out_at TEXT,
  by_uid TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS gate_log_org ON gate_log(org_id, in_at);

CREATE TABLE IF NOT EXISTS feedback (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES orgs(id),
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT NOT NULL DEFAULT '',
  phone TEXT,
  about TEXT NOT NULL DEFAULT '',   -- stay, restaurant, cafe, event
  ip_hash TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS feedback_org ON feedback(org_id, created_at);

-- ── Activity feed: a readable line on each audit entry ─────────────────────
ALTER TABLE audit_log ADD COLUMN summary TEXT;

-- ── One-time download links for Excel/CSV exports ──────────────────────────
CREATE TABLE IF NOT EXISTS export_tokens (
  token_hash TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  uid TEXT NOT NULL,
  kind TEXT NOT NULL,
  params_json TEXT NOT NULL DEFAULT '{}',
  expires_at TEXT NOT NULL,
  used_at TEXT
);

-- ── AI connector (MCP): owner keys, OAuth clients, codes and tokens ────────
CREATE TABLE IF NOT EXISTS ai_keys (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES orgs(id),
  uid TEXT NOT NULL,
  name TEXT NOT NULL,
  prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  last_used_at TEXT,
  revoked_at TEXT
);
CREATE TABLE IF NOT EXISTS ai_clients (
  client_id TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  redirect_uris_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ai_codes (
  code_hash TEXT PRIMARY KEY,
  key_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  redirect_uri TEXT NOT NULL,
  challenge TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ai_tokens (
  token_hash TEXT PRIMARY KEY,
  key_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('access', 'refresh')),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ai_tokens_key ON ai_tokens(key_id);
