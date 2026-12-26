import { PHRASES } from './phrases';

/**
 * Hindi for whole phrases. Screens are written in plain English; this turns each phrase into everyday Hindi
 * when Hindi is on. Numbers are taken out first, with the thin space Android puts before am/pm ("3 of 10 taken" is looked up as "# of # taken") and put back
 * in order, `{2}` in a translation picks a number when Hindi wants another order, and "A · B" is done part by
 * part. Names, dish names and anything not in the table come back as they are.
 */
const TABLE = new Map<string, string>();
for (const line of PHRASES.split('\n')) {
  const i = line.indexOf('=');
  if (i > 0) TABLE.set(line.slice(0, i).trim().toLowerCase().replace(/#%/g, '#'), line.slice(i + 1).trim());
}
const NUM = /[₹~]?\d+(?:[.,:]\d+)*(?:%|[ \u00a0\u202f]?(?:L|Cr|K|k|am|pm|AM|PM)\b)?/g;
const DATE = /^(?:(Mon|Tue|Wed|Thu|Fri|Sat|Sun),? )?(\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)( \d{4})?$/;
const MONTH_YEAR = /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{4})$/;
const MONTH: Record<string, string> = { Jan: 'जनवरी', Feb: 'फ़रवरी', Mar: 'मार्च', Apr: 'अप्रैल', May: 'मई', Jun: 'जून', Jul: 'जुलाई', Aug: 'अगस्त', Sep: 'सितंबर', Oct: 'अक्टूबर', Nov: 'नवंबर', Dec: 'दिसंबर' };

function one(text: string): string | undefined {
  const s = text.trim();
  if (!s) return undefined;
  const direct = TABLE.get(s.toLowerCase());
  if (direct !== undefined) return direct;
  const d = DATE.exec(s);
  if (d) return `${d[1] ? `${TABLE.get(d[1].toLowerCase()) ?? d[1]}, ` : ''}${d[2]} ${MONTH[d[3]!]}${d[4] ?? ''}`;
  const my = MONTH_YEAR.exec(s);
  if (my) return `${MONTH[my[1]!]} ${my[2]}`;
  const nums = s.match(NUM);
  if (!nums) return undefined;
  const hit = TABLE.get(s.replace(NUM, '#').toLowerCase());
  if (hit === undefined) return undefined;
  let k = 0;
  return hit.replace(/#|\{(\d)\}/g, (_, n: string | undefined) => (n ? nums[Number(n) - 1] : nums[k++]) ?? '');
}

/** The Hindi for a phrase, or undefined when there is none. */
export function hindi(text: string): string | undefined {
  const whole = one(text);
  const lead = /^\s*/.exec(text)![0];
  const tail = /\s*$/.exec(text)![0];
  if (whole !== undefined) return lead + whole + tail;
  for (const sep of [' · ', '\n', ' → ', ': ', ', ']) {
    if (!text.includes(sep)) continue;
    const parts = text.split(sep);
    const done = parts.map((p) => one(p));
    if (done.some((d) => d !== undefined)) return parts.map((p, i) => done[i] ?? (sep !== ': ' && sep !== ', ' ? hindi(p) : undefined) ?? p).join(sep);
  }
  return undefined;
}
