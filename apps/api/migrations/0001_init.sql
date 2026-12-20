-- AtithiFlow D1 schema. Every business row carries org_id; money is integer paise; dates are YYYY-MM-DD.

CREATE TABLE IF NOT EXISTS users (
  uid TEXT PRIMARY KEY,
  email TEXT,
  name TEXT,
  consent_version TEXT,
  consent_marketing INTEGER NOT NULL DEFAULT 0,
  consent_analytics INTEGER NOT NULL DEFAULT 0,
  consent_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS orgs (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  venue_type TEXT NOT NULL,
  city TEXT NOT NULL,
  phone TEXT,
  gstin TEXT,
  gst_percent REAL NOT NULL DEFAULT 18,
  upi_id TEXT,
  hold_hours INTEGER NOT NULL DEFAULT 72,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS members (
  org_id TEXT NOT NULL,
  uid TEXT NOT NULL,
  role TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (org_id, uid)
);
CREATE INDEX IF NOT EXISTS members_uid ON members(uid);

CREATE TABLE IF NOT EXISTS invites (
  code TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  role TEXT NOT NULL,
  created_by TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_by TEXT,
  used_at TEXT
);

CREATE TABLE IF NOT EXISTS spaces (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  capacity_min INTEGER NOT NULL,
  capacity_max INTEGER NOT NULL,
  base_plate_paise INTEGER NOT NULL,
  rent_paise INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS spaces_org ON spaces(org_id);

CREATE TABLE IF NOT EXISTS leads (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  source TEXT NOT NULL,
  event_type TEXT NOT NULL,
  event_date TEXT,
  slot TEXT,
  space_id TEXT,
  guests INTEGER,
  budget_paise INTEGER,
  date_flexible INTEGER NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  stage TEXT NOT NULL DEFAULT 'new',
  lost_reason TEXT,
  first_response_minutes INTEGER,
  site_visit_done INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS leads_org_stage ON leads(org_id, stage, updated_at);

CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  lead_id TEXT,
  space_id TEXT NOT NULL,
  date TEXT NOT NULL,
  slot TEXT NOT NULL,
  status TEXT NOT NULL,
  hold_expires_at TEXT,
  title TEXT NOT NULL,
  client_name TEXT NOT NULL,
  client_phone TEXT NOT NULL,
  event_type TEXT NOT NULL,
  guests INTEGER NOT NULL,
  actual_guests INTEGER,
  plate_paise INTEGER NOT NULL,
  rent_paise INTEGER NOT NULL DEFAULT 0,
  package_id TEXT,
  addons_json TEXT NOT NULL DEFAULT '[]',
  gst_percent REAL NOT NULL,
  start_time TEXT,
  end_time TEXT,
  notes TEXT NOT NULL DEFAULT '',
  beo_notes TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS bookings_org_date ON bookings(org_id, date);
CREATE INDEX IF NOT EXISTS bookings_hold ON bookings(status, hold_expires_at);

-- One row per occupied half-day. The PRIMARY KEY is what makes double booking impossible.
CREATE TABLE IF NOT EXISTS booking_slots (
  space_id TEXT NOT NULL,
  date TEXT NOT NULL,
  part TEXT NOT NULL CHECK (part IN ('morning', 'evening')),
  org_id TEXT NOT NULL,
  booking_id TEXT NOT NULL,
  PRIMARY KEY (space_id, date, part)
);
CREATE INDEX IF NOT EXISTS booking_slots_booking ON booking_slots(booking_id);

CREATE TABLE IF NOT EXISTS milestones (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  booking_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  label TEXT NOT NULL,
  due_paise INTEGER NOT NULL,
  due_date TEXT
);
CREATE INDEX IF NOT EXISTS milestones_booking ON milestones(booking_id);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  booking_id TEXT NOT NULL,
  milestone_id TEXT,
  amount_paise INTEGER NOT NULL,
  method TEXT NOT NULL,
  reference TEXT NOT NULL DEFAULT '',
  paid_on TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS payments_booking ON payments(booking_id);
CREATE INDEX IF NOT EXISTS payments_org_date ON payments(org_id, paid_on);

CREATE TABLE IF NOT EXISTS event_guests (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  booking_id TEXT NOT NULL,
  name TEXT NOT NULL,
  phone TEXT,
  side TEXT NOT NULL,
  diet TEXT NOT NULL,
  party_size INTEGER NOT NULL DEFAULT 1,
  table_no TEXT NOT NULL DEFAULT '',
  vip INTEGER NOT NULL DEFAULT 0,
  rsvp TEXT NOT NULL DEFAULT 'pending',
  checked_in_at TEXT
);
CREATE INDEX IF NOT EXISTS event_guests_booking ON event_guests(booking_id);

CREATE TABLE IF NOT EXISTS items (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  unit TEXT NOT NULL,
  reorder_level REAL NOT NULL DEFAULT 0,
  cost_paise INTEGER NOT NULL DEFAULT 0,
  shelf_life_days INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS items_org ON items(org_id, active);

-- Append-only ledger. qty is signed in the item's unit: on hand = SUM(qty).
CREATE TABLE IF NOT EXISTS stock_moves (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  type TEXT NOT NULL,
  qty REAL NOT NULL,
  unit_cost_paise INTEGER,
  booking_id TEXT,
  reason TEXT,
  expires_on TEXT,
  note TEXT NOT NULL DEFAULT '',
  by_uid TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS stock_moves_item ON stock_moves(org_id, item_id, created_at);
CREATE INDEX IF NOT EXISTS stock_moves_booking ON stock_moves(booking_id);

CREATE TABLE IF NOT EXISTS packages (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  name TEXT NOT NULL,
  kind TEXT NOT NULL,
  plate_paise INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS package_lines (
  package_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  qty_per_plate REAL NOT NULL,
  PRIMARY KEY (package_id, item_id)
);

CREATE TABLE IF NOT EXISTS vendors (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  name TEXT NOT NULL,
  phone TEXT,
  categories_json TEXT NOT NULL DEFAULT '[]',
  gstin TEXT
);

CREATE TABLE IF NOT EXISTS purchase_orders (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  vendor_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  expected_on TEXT,
  note TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  received_at TEXT
);
CREATE TABLE IF NOT EXISTS po_lines (
  po_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  qty REAL NOT NULL,
  unit_cost_paise INTEGER NOT NULL,
  PRIMARY KEY (po_id, item_id)
);

CREATE TABLE IF NOT EXISTS audit_log (
  id TEXT PRIMARY KEY,
  org_id TEXT,
  uid TEXT NOT NULL,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT,
  at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS audit_org ON audit_log(org_id, at);
