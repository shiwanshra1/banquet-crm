// Draws the app icons (pastel plate + cloche) as PNGs with only Node's zlib — no image tools needed.
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
function png(w, h, px) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; for (let x = 0; x < w; x++) { const [r, g, b, a] = px(x, y); const o = y * (w * 4 + 1) + 1 + x * 4; raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; raw[o + 3] = a; } }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), 255];
const BLUE = hex('#1565C0'), MINT = hex('#D5F0E0'), SUN = hex('#FFE08A'), WHITE = hex('#FFFFFF'), BG = hex('#F3FAF6'), CLEAR = [0, 0, 0, 0];

// Shape in a 0..1 box: cloche dome + plate line + knob + a small sun.
function art(u, v) {
  const dx = u - 0.5, dy = v - 0.6;
  if (Math.abs(v - 0.64) < 0.025 && Math.abs(dx) < 0.33) return WHITE; // plate
  if (dy < 0 && dx * dx + (dy * dy) / 0.9 < 0.27 * 0.27) return WHITE; // dome
  if ((u - 0.5) ** 2 + (v - 0.3) ** 2 < 0.035 ** 2) return WHITE; // knob
  if ((u - 0.76) ** 2 + (v - 0.24) ** 2 < 0.06 ** 2) return SUN;
  return null;
}
const rounded = (x, y, s, r) => { const cx = Math.min(Math.max(x, r), s - r), cy = Math.min(Math.max(y, r), s - r); return (x - cx) ** 2 + (y - cy) ** 2 <= r * r; };

mkdirSync('assets/brand', { recursive: true });
const S = 1024;
writeFileSync('assets/brand/icon.png', png(S, S, (x, y) => (!rounded(x, y, S, 220) ? CLEAR : art(x / S, y / S) ?? BLUE)));
// Adaptive icon foreground: art inside the 66% safe zone, transparent around (background colour comes from app.config).
writeFileSync('assets/brand/adaptive-icon.png', png(S, S, (x, y) => { const u = (x / S - 0.5) / 0.62 + 0.5, v = (y / S - 0.5) / 0.62 + 0.5; return u < 0 || u > 1 || v < 0 || v > 1 ? CLEAR : art(u, v) ?? CLEAR; }));
// Splash: blue disc with the art, on transparent (splash background is set in app.config).
writeFileSync('assets/brand/splash.png', png(400, 400, (x, y) => { const u = x / 400, v = y / 400; return (u - 0.5) ** 2 + (v - 0.5) ** 2 > 0.5 ** 2 ? CLEAR : art(u, v) ?? BLUE; }));
void MINT; void BG;
console.log('icons written');
