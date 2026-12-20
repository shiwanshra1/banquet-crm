import type { IsoDate } from './dates';
import type { Slot } from './models';

export interface ParsedEnquiry {
  name?: string;
  phone?: string;
  guests?: number;
  budgetPaise?: number;
  eventDate?: IsoDate;
  slot?: Slot;
  eventType?: 'wedding' | 'reception' | 'engagement' | 'birthday' | 'corporate' | 'kitty_party' | 'religious';
}

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

/** Works out the year for a day+month: the next occurrence on or after today. */
function nextDate(day: number, month: number, today: IsoDate, year?: number): IsoDate | undefined {
  if (day < 1 || day > 31 || month < 1 || month > 12) return undefined;
  const pad = (n: number) => String(n).padStart(2, '0');
  const ty = Number(today.slice(0, 4));
  let y = year ?? ty;
  if (y < 100) y += 2000;
  let d = `${y}-${pad(month)}-${pad(day)}`;
  if (!year && d < today) d = `${y + 1}-${pad(month)}-${pad(day)}`;
  return d;
}

/**
 * Pulls the useful bits out of a pasted WhatsApp / Instagram enquiry, e.g.
 * "Hi I'm Rahul Sharma, need hall for wedding on 14 Feb for 400 pax, budget 6 lakh. 98765 43210".
 * Everything is optional: the form shows what was found and the user fixes the rest.
 */
export function parseEnquiry(text: string, today: IsoDate): ParsedEnquiry {
  const t = text.replace(/\s+/g, ' ').trim();
  const lower = t.toLowerCase();
  const out: ParsedEnquiry = {};

  const ph = t.match(/(?:\+?91[\s-]?)?([6-9]\d{4})[\s-]?(\d{5})\b/);
  if (ph) out.phone = `${ph[1]}${ph[2]}`;

  const g = lower.match(/(\d{2,5})\s*(?:\+\s*)?(?:pax|guests?|people|persons?|log|plates?|members?)\b/) ?? lower.match(/(?:guests?|pax|people)\s*(?:of|:|-)?\s*(\d{2,5})/);
  if (g) out.guests = Number(g[1]);

  const b = lower.match(/(?:budget|₹|rs\.?|inr)\s*(?:is|of|:|-)?\s*(?:around|approx\.?|~)?\s*([\d.,]+)\s*(lakh|lac|lakhs|l|k|thousand|cr|crore)?/);
  if (b && b[1]) {
    const n = Number(b[1].replace(/,/g, ''));
    const unit = b[2] ?? '';
    const mult = /^(lakh|lac|lakhs|l)$/.test(unit) ? 1e5 : /^(k|thousand)$/.test(unit) ? 1e3 : /^(cr|crore)$/.test(unit) ? 1e7 : 1;
    if (Number.isFinite(n) && n > 0) out.budgetPaise = Math.round(n * mult * 100);
  }

  const dm = lower.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s*(?:of\s*)?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?(?:\s*,?\s*(\d{2,4}))?/);
  const md = lower.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s*(\d{1,2})(?:st|nd|rd|th)?(?:\s*,?\s*(\d{4}))?/);
  const num = lower.match(/\b(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?\b/);
  if (dm) out.eventDate = nextDate(Number(dm[1]), MONTHS[dm[2]!]!, today, dm[3] ? Number(dm[3]) : undefined);
  else if (md) out.eventDate = nextDate(Number(md[2]), MONTHS[md[1]!]!, today, md[3] ? Number(md[3]) : undefined);
  else if (num) out.eventDate = nextDate(Number(num[1]), Number(num[2]), today, num[3] ? Number(num[3]) : undefined);

  if (/full ?day|whole day|day and night/.test(lower)) out.slot = 'full_day';
  else if (/\b(morning|lunch|day ?time|afternoon)\b/.test(lower)) out.slot = 'morning';
  else if (/\b(evening|night|dinner)\b/.test(lower)) out.slot = 'evening';

  const types: Array<[RegExp, NonNullable<ParsedEnquiry['eventType']>]> = [
    [/reception/, 'reception'],
    [/engag|ring ceremony|roka|sagai/, 'engagement'],
    [/wedding|marriage|shaadi|vivah|shadi/, 'wedding'],
    [/birthday|bday/, 'birthday'],
    [/corporate|conference|office|offsite|seminar/, 'corporate'],
    [/kitty/, 'kitty_party'],
    [/puja|pooja|path|jagran|katha/, 'religious'],
  ];
  out.eventType = types.find(([re]) => re.test(lower))?.[1];

  const nm = t.match(/(?:i am|i'm|this is|my name is|name\s*[:-])\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2})/i);
  if (nm && nm[1]) out.name = nm[1].replace(/\b\w/g, (c) => c.toUpperCase());

  return out;
}
