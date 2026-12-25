import * as Print from 'expo-print';
import { qrPath } from './qr';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const qrSvg = (text: string, mm: number) => {
  const { size, d } = qrPath(text);
  return `<svg width="${mm}mm" height="${mm}mm" viewBox="-2 -2 ${size + 4} ${size + 4}"><path d="${d}" fill="#101828"/></svg>`;
};
/** Closing the print window without printing is not an error. */
const print = (html: string) => Print.printAsync({ html }).catch(() => undefined);
const page = (body: string, css: string) => `<html><head><meta charset="utf-8"><style>*{box-sizing:border-box}body{font-family:sans-serif;color:#101828;margin:10mm}${css}</style></head><body>${body}</body></html>`;

/** Staff QR cards, eight to an A4 sheet, to cut out and hang on a lanyard. */
export const printBadges = (property: string, people: { name: string; title: string; code: string }[]) =>
  print(page(`<div class="g">${people.map((p) => `<div class="c"><small>${esc(property)}</small>${qrSvg(p.code, 38)}<b>${esc(p.name)}</b><span>${esc(p.title || 'Staff')}</span></div>`).join('')}</div>`,
    '.g{display:flex;flex-wrap:wrap;gap:4mm}.c{width:85mm;height:62mm;border:1px solid #98A2B3;border-radius:4mm;display:flex;flex-direction:column;align-items:center;justify-content:center;page-break-inside:avoid}b{font-size:15pt}small,span{color:#475467;font-size:10pt}'));

export interface PrintBill { property: string; lines: string[]; title: string; info: [string, string][]; rows: [string, string][]; totals: [string, string][] }
/** A guest bill on paper, or saved as a PDF from the same print window. */
export const printBill = (b: PrintBill) => {
  const table = (r: [string, string][], cls = '') => `<table class="${cls}">${r.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="r">${esc(v)}</td></tr>`).join('')}</table>`;
  return print(page(`<h1>${esc(b.property)}</h1>${b.lines.filter(Boolean).map((l) => `<div class="m">${esc(l)}</div>`).join('')}<h2>${esc(b.title)}</h2>${table(b.info)}<hr>${table(b.rows)}<hr>${table(b.totals, 't')}<p class="m">Thank you for staying with us!</p>`,
    'h1{font-size:18pt;margin:0}h2{font-size:13pt}table{width:100%;border-collapse:collapse;font-size:11pt}td{padding:1.5mm 0}.r{text-align:right}.m{color:#475467;font-size:10pt}.t{font-weight:bold}hr{border:0;border-top:1px solid #98A2B3}'));
};
