-- Airbnb / homestay properties. Only new tables: nothing a hotel, cafe or banquet hall uses is changed.
-- What a guest books is a row in `rooms` (so the no-double-booking guard and the guest bill are shared);
-- `homes` and `home_units` say which home it belongs to.
CREATE TABLE IF NOT EXISTS homes (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES orgs(id),
  name TEXT NOT NULL,
  address TEXT NOT NULL DEFAULT '',
  wifi_name TEXT NOT NULL DEFAULT '',
  wifi_pass TEXT NOT NULL DEFAULT '',
  entry_note TEXT NOT NULL DEFAULT '',      -- where the key is, gate code
  rules TEXT NOT NULL DEFAULT '',
  check_in_time TEXT NOT NULL DEFAULT '14:00',
  check_out_time TEXT NOT NULL DEFAULT '11:00',
  cleaning_fee_paise INTEGER NOT NULL DEFAULT 0,
  checklist_json TEXT NOT NULL DEFAULT '[]', -- empty = the usual list
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS homes_org ON homes(org_id);

-- One row per thing a guest can book: the whole home, or one room in it.
CREATE TABLE IF NOT EXISTS home_units (
  room_id TEXT PRIMARY KEY REFERENCES rooms(id),
  org_id TEXT NOT NULL REFERENCES orgs(id),
  home_id TEXT NOT NULL REFERENCES homes(id),
  name TEXT NOT NULL,
  sleeps INTEGER NOT NULL DEFAULT 2,
  calendar_token TEXT NOT NULL UNIQUE        -- secret part of the calendar link given to Airbnb
);
CREATE INDEX IF NOT EXISTS home_units_home ON home_units(home_id);

CREATE TABLE IF NOT EXISTS home_caretakers (
  home_id TEXT NOT NULL REFERENCES homes(id),
  uid TEXT NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id),
  PRIMARY KEY (home_id, uid)
);
CREATE INDEX IF NOT EXISTS home_caretakers_uid ON home_caretakers(org_id, uid);

-- Which site a booking came from, and its id there so the same booking is never added twice.
CREATE TABLE IF NOT EXISTS home_stays (
  stay_id TEXT PRIMARY KEY REFERENCES stays(id),
  org_id TEXT NOT NULL REFERENCES orgs(id),
  room_id TEXT NOT NULL,
  site TEXT NOT NULL,
  external_id TEXT,
  UNIQUE (room_id, site, external_id)
);

-- Calendar links pasted from Airbnb, Booking.com and others.
CREATE TABLE IF NOT EXISTS home_calendars (
  room_id TEXT NOT NULL REFERENCES rooms(id),
  site TEXT NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id),
  url TEXT NOT NULL,
  synced_at TEXT,
  problem TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (room_id, site)
);

-- Every cleaning after a guest: who did it, the ticks, the condition, damage and what to buy.
CREATE TABLE IF NOT EXISTS home_cleanings (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES orgs(id),
  home_id TEXT NOT NULL,
  room_id TEXT NOT NULL,
  stay_id TEXT,
  condition TEXT NOT NULL,                   -- good, small_damage, big_damage
  skipped_json TEXT NOT NULL DEFAULT '[]',   -- jobs left undone
  damage TEXT NOT NULL DEFAULT '',
  left_behind TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  to_buy TEXT NOT NULL DEFAULT '',
  bought_at TEXT,
  ticket_id TEXT,
  started_at TEXT,
  done_at TEXT NOT NULL,
  by_uid TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS home_cleanings_org ON home_cleanings(org_id, done_at);
CREATE INDEX IF NOT EXISTS home_cleanings_home ON home_cleanings(home_id, done_at);

CREATE TABLE IF NOT EXISTS home_costs (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES orgs(id),
  home_id TEXT NOT NULL REFERENCES homes(id),
  kind TEXT NOT NULL,
  amount_paise INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  spent_on TEXT NOT NULL,
  by_uid TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS home_costs_org ON home_costs(org_id, spent_on);
