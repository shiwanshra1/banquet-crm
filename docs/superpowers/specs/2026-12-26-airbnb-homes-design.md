# Airbnb homes and the super admin dashboard

**Why.** An Airbnb owner with several homes needs to see which are free, which are being cleaned and how each guest left them, and to put caretakers in charge. The person who runs AtithiFlow needs to see who uses it and who needs help. The hotel, cafe and banquet parts must not change.

## Airbnb
- A new kind of property, `airbnb`, with its own home page, menu and tabs. New tables only (`0006_airbnb.sql`).
- What a guest books is a row in `rooms`, so the no-double-booking guard, guest bill, payments and repairs are shared with hotels.
- Roles: owner, manager, caretaker. A caretaker reaches only the homes given to them and never sees earnings, only what to collect.
- After check-out a home needs cleaning. The caretaker ticks the jobs and gives the condition (good, small or big damage). Damage opens a repair and can close the home.
- Food comes from the same menu and goes on the guest's bill.
- Calendar links (.ics) work both ways with Airbnb, Booking.com and one other site. They are read when the owner opens the app (free plan: no timer). They carry dates only.
- When a site has already collected the money, one payment line keeps the stay settled, also if the guest leaves early.
- Leads use the same leads pages, with "stay" in place of an event.

## Super admin
- Emails in the `ADMIN_EMAILS` secret, never in the code. Google must have confirmed the email. Everyone else gets "not found".
- Shows properties, owners, team members by role, who opened the app each day, quiet properties, and messages from owners. New tables only (`0007_admin.sql`).
- Never shows guests, bills or amounts of a property.
- Opens are counted from the day this goes live; earlier sign-ins were not recorded.

## Considered and dropped
- Reusing the hotel pages for homes: a caretaker would meet many hotel words, and hotel pages would have to change.
- Separate booking tables: two double-booking guards and two bills to keep right.
- Airbnb's own partner connection: only for approved companies.
