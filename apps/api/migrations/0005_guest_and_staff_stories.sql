-- Gaps found by following each person through a day (Dec 2026).

-- The secret inside a staff member's QR code. Making a new one stops the old card from working.
ALTER TABLE staff ADD COLUMN badge_key TEXT;

-- Hotel staff often work a morning and an evening: the hours between are not paid as work.
ALTER TABLE attendance ADD COLUMN break_minutes INTEGER NOT NULL DEFAULT 0;

-- One cafe bill paid in parts (some cash, some UPI): [{"method":"cash","amountPaise":50000}, …]
ALTER TABLE orders ADD COLUMN pays_json TEXT;

-- What was paid to the supplier, and how. Goods received but not paid are what the property owes.
ALTER TABLE purchase_orders ADD COLUMN paid_paise INTEGER;
ALTER TABLE purchase_orders ADD COLUMN paid_method TEXT;
ALTER TABLE purchase_orders ADD COLUMN paid_at TEXT;
