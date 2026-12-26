import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { hindi } from '../../i18n/src/hindi';

// Loaded by address: this package's type check does not know the app's own imports.
const file = '../../../apps/mobile/src/lib/tours';
const { pageOf, TOURS } = (await import(/* @vite-ignore */ new URL(file, import.meta.url).href)) as { pageOf: (s: string[]) => string; TOURS: Record<string, { title: string; body: string }[]> };

const APP = join(__dirname, '../../../apps/mobile/app');
const pages = (dir: string, at: string[] = []): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((f) =>
    f.isDirectory() ? pages(join(dir, f.name), [...at, f.name]) : f.name.endsWith('.tsx') && !f.name.startsWith('_') && !f.name.startsWith('+') ? [pageOf([...at, f.name.replace('.tsx', '')])] : [],
  );

describe('first-time cards', () => {
  it('names a page the same way whichever booking it shows', () => {
    expect(pageOf(['(tabs)'])).toBe('/');
    expect(pageOf(['(tabs)', 'leads'])).toBe('/leads');
    expect(pageOf(['booking', '[id]', 'beo'])).toBe('/booking/[id]/beo');
  });
  it('explains every page of the app, and no page that is gone', () => {
    const all = pages(APP);
    expect(all.length).toBeGreaterThan(50);
    expect(all.filter((p) => !TOURS[p]?.length)).toEqual([]);
    expect(Object.keys(TOURS).filter((p) => !all.includes(p))).toEqual([]);
  });
  it('is in Hindi too', () => {
    const words = Object.values(TOURS).flat().flatMap((s) => [s.title, s.body]);
    expect(words.filter((w) => !hindi(w))).toEqual([]);
  });
});
