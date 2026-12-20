-- Phase 2: HRMS, cafe, hotel rooms. Same rules as Phase 1: money in paise, times in ISO UTC, dates YYYY-MM-DD (IST).

-- ── HRMS ────────────────────────────────────────────────────────────────
ALTER TABLE orgs ADD COLUMN kiosk_secret TEXT;
ALTER TABLE orgs ADD COLUMN work_days INTEGER NOT NULL DEFAULT 26;

CREATE TABLE IF NOT EXISTS staff (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES orgs(id),
  uid TEXT,                         -- linked app user (for self check-in), optional
  name TEXT NOT NULL,
  phone TEXT,
  title TEXT NOT NULL DEFAULT '',   -- waiter, cook, helper, manager…
  pay_type TEXT NOT NULL CHECK (pay_type IN ('monthly', 'daily', 'hourly')),
  rate_paise INTEGER NOT NULL DEFAULT 0,
  joined_on TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS staff_uid ON staff(org_id, uid) WHERE uid IS NOT NULL;

CREATE TABLE IF NOT EXISTS shifts (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES orgs(id),
  staff_id TEXT NOT NULL REFERENCES staff(id),
  date TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  booking_id TEXT,
  role_note TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS shifts_day ON shifts(org_id, date);

-- One attendance row per person per day.
CREATE TABLE IF NOT EXISTS attendance (
  org_id TEXT NOT NULL REFERENCES orgs(id),
  staff_id TEXT NOT NULL REFERENCES staff(id),
  date TEXT NOT NULL,
  check_in_at TEXT NOT NULL,
  check_out_at TEXT,
  method TEXT NOT NULL CHECK (method IN ('kiosk', 'manual')),
  status TEXT NOT NULL DEFAULT 'present' CHECK (status IN ('present', 'half_day', 'leave', 'absent')),
  note TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (staff_id, date)
);
CREATE INDEX IF NOT EXISTS attendance_org_day ON attendance(org_id, date);

CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES orgs(id),
  title TEXT NOT NULL,
  booking_id TEXT,
  staff_id TEXT,
  due_date TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done')),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  done_at TEXT
);
CREATE INDEX IF NOT EXISTS tasks_open ON tasks(org_id, status, due_date);

-- ── Cafe ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS cafe_tables (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES orgs(id),
  name TEXT NOT NULL,
  seats INTEGER NOT NULL DEFAULT 4,
  zone TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS menu_items (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES orgs(id),
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'other',
  price_paise INTEGER NOT NULL,
  diet TEXT NOT NULL DEFAULT 'veg',
  active INTEGER NOT NULL DEFAULT 1
);

-- Recipe per portion: selling a dish takes its raw material out of stock.
CREATE TABLE IF NOT EXISTS menu_item_lines (
  menu_item_id TEXT NOT NULL REFERENCES menu_items(id),
  item_id TEXT NOT NULL REFERENCES items(id),
  qty REAL NOT NULL,
  PRIMARY KEY (menu_item_id, item_id)
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES orgs(id),
  table_id TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'paid', 'cancelled')),
  guest_name TEXT NOT NULL DEFAULT '',
  guest_phone TEXT,
  gst_percent REAL NOT NULL DEFAULT 5,
  discount_paise INTEGER NOT NULL DEFAULT 0,
  pay_method TEXT,
  opened_by TEXT NOT NULL,
  opened_at TEXT NOT NULL,
  closed_at TEXT
);
CREATE INDEX IF NOT EXISTS orders_open ON orders(org_id, status);
-- Only one open order per table.
CREATE UNIQUE INDEX IF NOT EXISTS orders_one_open_per_table ON orders(table_id) WHERE status = 'open' AND table_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS order_lines (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  menu_item_id TEXT NOT NULL REFERENCES menu_items(id),
  qty INTEGER NOT NULL,
  price_paise INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  kot TEXT NOT NULL DEFAULT 'new' CHECK (kot IN ('new', 'sent', 'served')),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS order_lines_order ON order_lines(order_id);

-- ── Hotel rooms ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS rooms (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES orgs(id),
  number TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'standard',
  rate_paise INTEGER NOT NULL,
  floor TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1,
  UNIQUE (org_id, number)
);

CREATE TABLE IF NOT EXISTS stays (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES orgs(id),
  room_id TEXT NOT NULL REFERENCES rooms(id),
  booking_id TEXT,                  -- rooms blocked for a wedding party
  guest_name TEXT NOT NULL,
  guest_phone TEXT,
  check_in TEXT NOT NULL,           -- date
  check_out TEXT NOT NULL,          -- date (exclusive: the morning they leave)
  rate_paise INTEGER NOT NULL,
  gst_percent REAL NOT NULL DEFAULT 12,
  status TEXT NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved', 'in', 'out', 'cancelled')),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS stays_org ON stays(org_id, check_in);

-- Same guard as booking_slots: one row per room per night, so a room can never be sold twice.
CREATE TABLE IF NOT EXISTS room_nights (
  room_id TEXT NOT NULL,
  night TEXT NOT NULL,
  org_id TEXT NOT NULL,
  stay_id TEXT NOT NULL,
  PRIMARY KEY (room_id, night)
);
