# UI preferences

How AtithiFlow looks, moves and reads. Follow this for every new screen. It replaces the earlier pastel look
(December 2026) and matches the tokens the app uses (`packages/tokens/src/`).

## 1. The feel

A calm, premium blue-and-white app: 65% white and light blue, 20% navy and royal blue, 10% blue surfaces and
borders, 5% green, amber and red for status only. One main action per screen. No photos, only line icons and
the living hotel drawing on Home. Light and dark mode.

## 2. Colours

| Role | Light | Dark | Use |
|---|---|---|---|
| Background | `#F2F7FC` | `#081426` | Behind everything |
| Surface | `#FFFFFF` | `#0F2038` | Cards, sheets |
| Border | `#C9D9EA` | `#26405F` | 1 px card border |
| Header | `#06366D` | `#051B36` | App header, white words on it |
| Ink / muted | `#101828` / `#526174` | `#EEF4FB` / `#A9BACF` | Text / second line |
| Primary | `#0755A6` | `#8CC1F5` | Blue words, icons |
| Primary fill | `#0755A6` | `#1467BE` | Filled buttons, white words |
| Primary soft | `#DCEBFA` | `#1B3558` | Icon tiles, chosen chips |
| Success / warning / danger | `#157347` / `#8A5300` / `#B42F2F` | see `colors.ts` | Status only, always with a word |

- Never colour alone: every status also has a word or an icon. Contrast at least 4.5:1.
- Screens use `useTheme()` and the token names; no hex values in screens (the QR code is always black on white).

## 3. Shape, spacing, type

- Spacing 8 / 16 / 24. Cards radius 20, buttons 48 high, anything tapped at least 48, main targets 56.
- Noto Sans, so Hindi and English look equally good. Money in Indian grouping: `₹1,25,000`.
- Icons: Material Community Icons only, outline where there is one, with a word next to it.

## 4. Layout

- Nothing is shown in two places. A card says at most two lines; the rest opens on tap.
- Choices are picture tiles, not dropdowns. Times and dates are picked, not typed.
- Bottom bar with a raised centre button; everything else in the side menu, with search.
- Empty screens say what will be here and offer the one action that fills it. Errors offer "Try again".

## 5. Motion

- Springs (`react-native-reanimated`), always interruptible. Pressed things sink to 95%.
- Cards, sheets and messages arrive calmly and can be read at once: about 5% past the mark, still in 0.3 s. Use `calm()` for
  anything that pops up; never a visible wobble.
- Slide to confirm for paying and sending; hold to confirm for deleting and cancelling.
- Rolling numbers, a tick on save, a shake on a wrong entry. "Reduce motion" on the phone is respected.

## 6. Warn, never block

If something looks wrong (hall already busy, bill not paid, no ID), the app says so in one line and lets the
person go on. It refuses only what can never be right, such as paying the same bill twice.

## 7. Words

- Short, plain words. Buttons say what happens: "Save booking", "Send to kitchen".
- Hindi is everyday Hindi with the English words people use (check-in, bill, stock). Phrases live in
  `packages/i18n/src/phrases.ts`.
- Every estimate says it is one, and why.

## 8. Don'ts

No photos or uploads (the camera only reads QR codes), no in-app chatbot, no GPS tracking of staff, no mixed
icon packs, no small tap targets, no gradients on buttons.
