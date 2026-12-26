-- For the people who run AtithiFlow itself. Only new tables.
-- One row per person, property and day: who opened the app, and when they last did.
CREATE TABLE IF NOT EXISTS app_opens (
  uid TEXT NOT NULL,
  org_id TEXT NOT NULL,
  day TEXT NOT NULL,
  role TEXT NOT NULL,
  opens INTEGER NOT NULL DEFAULT 1,
  last_at TEXT NOT NULL,
  PRIMARY KEY (uid, org_id, day)
);
CREATE INDEX IF NOT EXISTS app_opens_day ON app_opens(day);
CREATE INDEX IF NOT EXISTS app_opens_org ON app_opens(org_id, day);

-- Questions, complaints and ideas from owners and staff to AtithiFlow.
CREATE TABLE IF NOT EXISTS help_requests (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES orgs(id),
  uid TEXT NOT NULL,
  kind TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',      -- open, done
  reply TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  replied_at TEXT
);
CREATE INDEX IF NOT EXISTS help_status ON help_requests(status, created_at);
CREATE INDEX IF NOT EXISTS help_person ON help_requests(uid, created_at);
