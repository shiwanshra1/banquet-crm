-- Cloudflare D1 (Free Tier) Operational, Inventory & ML Analytics Schema
CREATE TABLE IF NOT EXISTS commodities (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  sku TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  unit TEXT NOT NULL,
  physical_stock REAL NOT NULL DEFAULT 0,
  reserved_for_events REAL NOT NULL DEFAULT 0,
  reorder_threshold REAL NOT NULL DEFAULT 0,
  unit_cost_inr REAL NOT NULL DEFAULT 0,
  shelf_life_days INTEGER NOT NULL DEFAULT 7,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS stock_movements (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  commodity_id TEXT NOT NULL,
  movement_type TEXT NOT NULL, -- 'cafe_sale' | 'banquet_lock' | 'restock' | 'wastage'
  quantity REAL NOT NULL,
  reference_id TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sales_daily (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  channel TEXT NOT NULL, -- 'cafe' | 'banquet_package'
  sale_date TEXT NOT NULL,
  units_sold INTEGER NOT NULL,
  revenue_inr REAL NOT NULL,
  food_cost_inr REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS shift_logs (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  staff_id TEXT NOT NULL,
  booking_id TEXT,
  shift_date TEXT NOT NULL,
  shift_slot TEXT NOT NULL,
  punch_method TEXT NOT NULL, -- 'nfc_tap' | 'biometric_webauthn' | 'qr_kiosk' | 'pin'
  punch_in_at TEXT NOT NULL,
  punch_out_at TEXT,
  overtime_hours REAL NOT NULL DEFAULT 0,
  tips_share_inr REAL NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS kb_articles (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  summary TEXT NOT NULL,
  content TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
