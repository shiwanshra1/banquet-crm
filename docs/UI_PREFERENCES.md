# UI preferences

The founder's taste for how AtithiFlow (and sister apps such as Anvaddya Farms) should look, move and read.
Follow this for every new screen, slide or web page. It comes from `UX_REVAMP_1_1.md` §3 and the tokens
the app actually uses (`packages/tokens/src/`).

---

## 1. The feel in one paragraph

A premium, calm app. A very light mint-white background, white cards with a thin pale-blue border and a
20 dp radius, soft airy shadows, pale icon tiles holding thin line icons. **Blue for actions and links,
green for growth and "good"**, navy text, grey secondary text. Pastel accents only for status. Bold
headings, small numbered labels (`01`), tiny uppercase grey tags in card corners (`HALL A · 12 DEC`),
`Explore →` text links. Big touch targets and a lot of white space. Things move with springs, sheets slide
up, buttons sink a little when pressed. **No photos**: flat pastel illustrations and icons only.

---

## 2. Colours

### 2.1 Palette

| Name | Hex | Use |
|---|---|---|
| Background | `#F3FAF6` | App background (mint-white) |
| Background alt | `#F4F8FD` | Alternate sections, sheets, the "Estimate" area of charts (blue-white) |
| Card | `#FFFFFF` | Cards |
| Border | `#D6E4F5` | 1 px card border |
| Border strong | `#B7CBE6` | Inputs, dividers that must show |
| Border green | `#CFE8DA` | Border on "good"/growth cards |
| Blue | `#1E88E5` | Buttons, selected tab, centre button, icons, chart line |
| Blue text | `#1565C0` | Blue text and links (passes 4.5:1) |
| Blue pressed | `#0F4C92` | Pressed button |
| Blue soft | `#E8F1FC` | Icon tiles, chips, selected rows |
| Leaf green | `#2E9E62` | Growth, "good", positive change (fills and icons) |
| Leaf text | `#1A6B43` | Green text |
| Leaf soft | `#D5F0E0` | Mint pastel: free, healthy, done |
| Sun | `#FFF3C4` | Butter yellow: "soon", on hold |
| Sun glow | `#FFE08A` | Sun highlight |
| Peach | `#FFE4CC` | Due today, needs attention |
| Amber | `#C2410C` | Warning text on peach or sun |
| Lavender | `#E6E3F5` | Completed, calm accents |
| Rain | `#DCEBFA` | Light blue accent |
| Night | `#2B3A67` | Dark navy accent, text on lavender |
| Ink | `#0F172A` | Navy body text |
| Ink muted | `#56657A` | Secondary text (darker than the spec's `#64748B` so it passes contrast) |
| Ink subtle | `#94A3B8` | Hints, disabled, placeholders |
| Danger | `#B42F2F` | Danger text |
| Danger fill | `#D64545` | Real danger only, always with an icon and a word |
| Danger soft | `#FDE2E2` | Danger background |

### 2.2 Rules

- **One colour leads:** blue does the acting, green does the praising. Everything else is a quiet pastel.
- **Never colour alone.** Every status also has a word (and usually an icon): "Free", "On hold", "Confirmed".
- **Contrast ≥ 4.5:1** for all text. Navy on pastel passes; **never white text on a pastel**.
- Bright swatches are for fills, icons and charts; text uses the darker `… text` twin.

### 2.3 Status colours

| Status | Background | Text |
|---|---|---|
| Free | Leaf soft `#D5F0E0` | Leaf text `#1A6B43` |
| On hold | Sun `#FFF3C4` | Amber `#C2410C` |
| Confirmed | Blue soft `#E8F1FC` | Blue text `#1565C0` |
| Completed | Lavender `#E6E3F5` | Night `#2B3A67` |
| Cancelled | Danger soft `#FDE2E2` | Danger `#B42F2F` |

### 2.4 Chart colours (in this order)

`#1E88E5` blue · `#2E9E62` green · `#F4A261` orange · `#9C8FE0` lavender · `#E36F8F` pink · `#4FB3BF` teal

---

## 3. Icons

- **Icon pack:** [Material Design Icons](https://pictogrammers.com/library/mdi/) through
  `MaterialCommunityIcons` from `@expo/vector-icons`. One pack only, never mixed.
- **Style:** thin line icons, so prefer the **`-outline`** variant whenever one exists (`calendar-outline`,
  `bed-outline`, `account-group-outline`, `phone-in-talk-outline`, `wrench-outline`).
- **Icon tiles:** the icon sits in a pale rounded tile (14 dp radius, `Blue soft` or another pastel), coloured
  with the matching bright swatch. Tiles are 56 dp in grids; smaller (40–44 dp) in list rows.
- **Icon + word, always.** Icons are decorative (hidden from screen readers); the word next to them carries
  the meaning.
- **Sizes:** 24 dp normal, 26 dp in the bottom bar, 32 dp on the raised centre button.
- Common picks: `plus`, `check`, `close`, `magnify`, `share-variant`, `whatsapp`, `content-save-outline`,
  `chevron-right`, `arrow-right`, `calendar-plus`, `cash`, `bed-outline`, `silverware-fork-knife`,
  `chef-hat`, `broom`, `truck-delivery-outline`, `swap-horizontal`, `party-popper`.
- In slides and web pages without MDI, use **Material Design** icons (e.g. `react-icons/md`) in the same
  pastel tiles.

---

## 4. Typography

- **Font:** **Noto Sans** (Regular 400, Medium 500, Bold 700). It covers Latin and Devanagari, so Hindi and
  English look equally good. Headings Bold; numbered labels Medium with letter-spacing 1.
- In PowerPoint, where Noto Sans may be missing: **Calibri**.

| Style | Size / line height (dp) | Use |
|---|---|---|
| Tag | 12 / 16 | Uppercase grey corner tags |
| Caption | 14 / 20 | Secondary lines |
| Label | 15 / 20 | Field labels, buttons |
| Body | 16 / 24 | Normal text |
| Body large | 18 / 26 | Important lines |
| Title | 20 / 28 | Card titles |
| Headline | 26 / 34 | Screen titles |
| Display | 34 / 42 | Big numbers |

- Hindi first with small English below where both are shown.
- Money in Indian grouping: `₹1,25,000`. Ranges, not single numbers, for anything estimated.

---

## 5. Shape, spacing and depth

- **Radius:** card 20 · tile 14 · button 16 · chip 999 (fully round) · small 8 / 12 · extra 24.
- **Spacing:** 4-point scale (2, 4, 6, 8, 12, 16, 20, 24, 32, 40, 48, 56, 64, 80 dp). Generous white space.
- **Touch targets:** at least **56 dp**.
- **Shadow (card):** `0 4 16 rgba(30,136,229,0.08)` — a blue-tinted, airy shadow (Android elevation 2).
- **Shadow (raised, e.g. centre button):** `0 8 20 rgba(30,136,229,0.16)` (elevation 6).
- Cards: white, 1 px `#D6E4F5` border, 20 radius, soft shadow. No heavy outlines, no stripes.

---

## 6. Motion and feel

Built with `react-native-reanimated`. **Springs, not fixed curves**, so every animation can be interrupted
and settles naturally.

| Spring | Damping / stiffness / mass | Use |
|---|---|---|
| Press | 18 / 420 / 0.6 | Button and card press |
| Bounce | 11 / 260 / 0.7 | Playful pops, success |
| Sheet | 22 / 240 / 0.9 | Bottom sheets sliding up and down |
| Digit | 16 / 180 / 0.8 | Rolling numbers |

- **Press:** every tappable thing sinks to **95 %** (rows 98 %) and springs back; optional haptic tick.
- **Tabs:** squish to 86 % on tap.
- **Sheets** slide up from the bottom; drag down past 30 % or flick (> 900 px/s) to close.
- **Hold to confirm** (1.5 s) and **slide to confirm** for anything that can't be undone.
- **Rolling numbers** for totals; a **success tick** when something saves; a **shake** on a wrong entry.
- **Toasts** for 3.5 s, with a haptic.
- Fixed durations for fades: 120 / 200 / 320 ms.
- **Reduce motion** (phone setting) is respected: static frames instead.
- Everything must hold 60 fps on a low-end phone. No Lottie or Rive.

---

## 7. Charts

Drawn with `react-native-svg`, in the pastel style:

- **Sparkline** inside stat tiles: a thin line, no axes.
- **Area / line chart:** smooth line with a soft fill fading from 28 % to 2 %. Tap a point to read its value.
- **Forecasts:** the future part sits on a `#F4F8FD` background, the line greyed and dashed, labelled
  **"Estimate"**, with a P10–P90 band. Always add "not a promise" for money forecasts.
- **Bar chart** (stacked allowed, tap to read), **donut**, **ring** (progress / score), **heat map**
  (busy hours), always with a **legend** or labels.
- Quiet frames: light grid lines (`#D6E4F5`), muted axis labels, no chart junk.
- Stat tiles show a delta with an **arrow and a word** ("+8 % up"), never colour alone.

---

## 8. Illustrations and images

- **No real photos** anywhere (also no photo uploads, to keep the app free).
- Flat **pastel SVG illustrations** in one style for empty states and heroes.
- Empty states: a pastel icon tile or illustration, one-line title, short body, one action.

---

## 9. Layout and navigation

- **Curved top header:** greeting ("Namaste, {name}"), place, notification bell with an unread badge,
  hamburger on the left. Curved bottom edge, `Blue soft` fading into the background.
- **Bottom bar:** tabs with **icon + word**; selected tab = blue icon + bold word + a 4 dp pill under it;
  a **raised 64 dp round blue centre button** for the main action.
- **Hamburger / side menu** that slides in, grouped into cards (e.g. Run, Hotel, Team, Stock, Settings).
- Section headers with a small number (`01 Today`) and an `Explore →` link on the right.
- Card corner tags: tiny uppercase grey text (`ROOM 204 · 2 NIGHTS`).
- Lists: icon tile + title + subtitle + chevron, 56 dp rows.
- Grids of feature cards, 2 columns on phones.

---

## 10. Components to reuse

`Screen`, `Card` (tag / title / right / green), `ListRow`, `IconTile`, `StatTile`, `SectionHeader`,
`Sheet`, `BigButton` (primary / secondary / soft / danger / success, compact), `ChipPicker`, `Segmented`,
`TextField`, `DateField`, `SwitchRow`, `Badge` (blue / green / sun / peach / lavender / danger / grey),
`EmptyState`, `ErrorBanner`, `Loading`, `Toast`, `HoldToConfirm`, `SlideToConfirm`, `QrCode`,
`CurvedHeader`, `BottomBar`, and the charts (`Sparkline`, `AreaChart`, `BarChart`, `Donut`, `Ring`,
`Heatmap`, `Legend`).

---

## 11. Words

- Plain, short words; Hindi and English for every string.
- Buttons say what happens ("Save booking", "Send to kitchen"), not "Submit" or "OK".
- Numbers people act on are big; explanations are small and grey underneath.
- Every prediction shows its reason in one plain line.

---

## 12. Don'ts

- No photos or photo uploads.
- No colour as the only signal; no white text on pastel.
- No dark heavy themes, neon, gradients on buttons, or harsh black shadows.
- No mixing icon packs; no filled icons where an outline exists.
- No tiny tap targets (< 56 dp) and no cramped screens.
- No in-app chatbot.
- No fixed-curve "robotic" animations that can't be interrupted.
- In slides: no accent stripes or underline bars, no centred body text, no plain bullet-only slides.
