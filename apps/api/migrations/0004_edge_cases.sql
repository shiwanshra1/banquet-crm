-- Edge cases found while testing every role (Dec 2026).

-- Shared-phone PIN: five wrong tries lock that person's PIN for ten minutes.
ALTER TABLE staff ADD COLUMN pin_fails INTEGER NOT NULL DEFAULT 0;
ALTER TABLE staff ADD COLUMN pin_locked_until TEXT;

-- Why a banquet booking was cancelled. (Money given back is a payment with a minus amount.)
ALTER TABLE bookings ADD COLUMN cancel_reason TEXT;

-- Cash still owed when a guest was allowed to leave without paying in full, and who allowed it.
ALTER TABLE stays ADD COLUMN left_owing_paise INTEGER NOT NULL DEFAULT 0;

-- The bill as it stood at check-out. A later change of meal or room prices must not rewrite an issued invoice.
ALTER TABLE stays ADD COLUMN bill_json TEXT;

-- Why an order was cancelled after the kitchen had started on it.
ALTER TABLE orders ADD COLUMN cancel_reason TEXT;
