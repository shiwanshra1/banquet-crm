-- Seed initial commodities & Knowledge Base SOPs for live D1 database
INSERT OR IGNORE INTO commodities (id, org_id, sku, name, category, unit, physical_stock, reserved_for_events, reorder_threshold, unit_cost_inr, shelf_life_days, updated_at)
VALUES
  ('com-chicken', 'demo-org', 'PRT-001', 'Chicken Breast (Boneless)', 'protein', 'kg', 140, 95, 35, 320, 4, '2026-12-16T00:00:00Z'),
  ('com-paneer', 'demo-org', 'DRY-004', 'Fresh Malai Paneer', 'dairy', 'kg', 110, 78, 25, 360, 5, '2026-12-16T00:00:00Z'),
  ('com-arabica', 'demo-org', 'BEV-002', 'Specialty Arabica Beans', 'beverage', 'kg', 42, 4, 12, 1150, 60, '2026-12-16T00:00:00Z'),
  ('com-truffle-oil', 'demo-org', 'DRY-019', 'White Truffle Oil', 'dry_goods', 'bottles', 26, 0, 4, 1450, 180, '2026-12-16T00:00:00Z'),
  ('com-basmati', 'demo-org', 'GRN-003', 'Aged Basmati Rice', 'dry_goods', 'kg', 320, 150, 80, 135, 365, '2026-12-16T00:00:00Z');

INSERT OR IGNORE INTO kb_articles (id, org_id, title, category, summary, content, updated_at)
VALUES
  ('kb-1', 'demo-org', 'Standard Portioning: Royal Celebration Feast (380+ Pax)', 'recipe_sop', '140g boneless chicken, 120g paneer, and 180g basmati budgeted per plate.', 'Always lock BOM quantities 72 hours prior to the event. Keep 8% buffer for extra walk-in plates.', '2026-12-10'),
  ('kb-2', 'demo-org', 'NFC & Biometric Tap-In SOP for Gig Crews', 'banquet_beo', 'All event servers tap NFC badge or scan rotating Kiosk QR at staff gate.', 'Punch-in activates shift timetable, floor commands, and automatic overtime calculation past 11:30 PM.', '2026-12-14');
