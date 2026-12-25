import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';

export type Picked = { name: string; text: string } | { error: string } | null;
/** Opens the phone's file list and reads one CSV as text. The file stays on the phone; only the rows are sent. */
export async function pickCsv(): Promise<Picked> {
  // Phones label CSV files in many ways, so every file is offered and the content is checked instead.
  const r = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
  const f = r.canceled ? undefined : r.assets[0];
  if (!f) return null;
  if (/\.xlsx?$/i.test(f.name)) return { error: 'This is an Excel file. In Excel choose Save as, then CSV, and pick that file.' };
  if ((f.size ?? 0) > 500_000) return { error: 'This file is too big. Use at most 1,000 rows at a time.' };
  try {
    const text = await new File(f.uri).text();
    if (!text.trim()) return { error: 'This file is empty.' };
    if (text.startsWith('PK') || text.includes('\u0000') || !/[,;\t]/.test(text.split('\n')[0]!)) return { error: 'This is not a CSV file. In Excel choose Save as, then CSV.' };
    return { name: f.name, text };
  } catch {
    return { error: 'Could not read this file. Try copying it to Downloads first.' };
  }
}
