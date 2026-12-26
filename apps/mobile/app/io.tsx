import { useState } from 'react';
import { Linking, Share, View } from 'react-native';
import { addDays, todayIST, type IsoDate } from '@atithi/shared';
import { AppText, Badge, BigButton, Card, ChipPicker, DateField, Divider, ListRow, Pending, Screen, Segmented, TextField, useToast } from '@/components';
import { color, useTheme } from '@/theme';
import { api } from '@/lib/api';
import { pickCsv } from '@/lib/pickCsv';
import { many } from '@/lib/format';
import { invalidate, useApi } from '@/lib/store';
import { useSubmit } from '@/lib/useSubmit';

interface Template { kind: string; title: string; columns: { label: string; required: boolean; example: string }[]; tsv: string }
interface Result { dryRun: boolean; rows: number; ok?: number; added?: number; errors: { row: number; message: string }[]; preview?: Record<string, string>[] }

/** Excel in: copy rows from Excel/Sheets, paste, check, add. Excel out: a CSV link that opens in Excel. */
export default function ImportExport() {
  const [tab, setTab] = useState<'in' | 'out'>('in');
  return (
    <Screen title="Excel in / out" subtitle="Bring data in, take reports out">
      <Segmented options={[{ value: 'in', label: 'Import' }, { value: 'out', label: 'Export' }]} value={tab} onChange={setTab} />
      {tab === 'in' ? <ImportTab /> : <ExportTab />}
    </Screen>
  );
}

function ImportTab() {
  const { data, error, refresh } = useApi<{ templates: Template[] }>('/v1/io/import/templates');
  const [kind, setKind] = useState<string>();
  const [text, setText] = useState('');
  const [res, setRes] = useState<Result | null>(null);
  const { run, busy } = useSubmit();
  const toast = useToast();
  const [file, setFile] = useState<string>();
  const choose = async () => {
    const f = await pickCsv();
    if (!f) return;
    if ('error' in f) return toast({ message: f.error, tone: 'error' });
    setFile(f.name);
    setText(f.text);
    await go(true, f.text);
  };
  const t = data?.templates.find((x) => x.kind === kind);
  const go = async (dryRun: boolean, body = text) => {
    if (!kind) return;
    const r = await run(() => api.post<Result>(`/v1/io/import/${kind}`, { text: body, dryRun, skipBad: !dryRun }), dryRun ? undefined : 'Imported');
    if (r) {
      setRes(r);
      if (!dryRun) {
        invalidate('/v1');
        setText('');
        setFile(undefined);
      }
    }
  };
  if (!data) return <Pending error={error} onRetry={refresh} shape={['chips', 'text', 'button']} />;
  return (
    <>
      <ChipPicker label="What are you importing?" options={data.templates.map((x) => ({ value: x.kind, label: x.title }))} value={kind} onChange={(v) => { setKind(v); setRes(null); setText(''); setFile(undefined); }} scroll />
      {t ? (
        <>
          <Card tag="Columns" title="Keep this first row">
            <View className="flex-row flex-wrap gap-2">
              {t.columns.map((c) => <Badge key={c.label} tone={c.required ? 'blue' : 'grey'} label={`${c.label}${c.required ? ' *' : ''}`} />)}
            </View>
            <AppText variant="caption" tone="muted" className="mt-2">Example row: {t.columns.map((c) => c.example).join(' | ')}</AppText>
            <View className="mt-2"><BigButton compact variant="soft" icon="share-variant" label="Send the template to my email / WhatsApp" onPress={() => void Share.share({ message: t.tsv })} /></View>
          </Card>
          <BigButton icon="file-delimited-outline" label={file ? 'Choose another file' : 'Choose a CSV file'} onPress={choose} loading={busy} testID="pick-csv" />
          {file ? <AppText weight="medium">{file}</AppText> : null}
          {res ? (
            <Card tag={res.dryRun ? 'Check' : 'Done'} quiet={!res.errors.length}>
              <AppText weight="bold">{res.dryRun ? `${res.ok ?? 0} of ${res.rows} rows are fine` : `${res.added ?? 0} added`}</AppText>
              {res.errors.slice(0, 20).map((e, i) => <AppText key={i} variant="caption" tone="danger">Row {e.row}: {e.message}</AppText>)}
              {res.errors.length > 20 ? <AppText variant="caption" tone="danger">…and {res.errors.length - 20} more</AppText> : null}
            </Card>
          ) : null}
          {res?.dryRun && res.ok ? <BigButton variant="success" icon="database-import-outline" label={res.errors.length ? `Add the ${many(res.ok, 'good row')}` : `Add ${many(res.ok, 'row')}`} onPress={() => void go(false)} loading={busy} /> : null}
          {!file ? <TextField label="Or paste rows (from Excel or Google Sheets)" value={text} onChangeText={(v) => { setText(v); setRes(null); }} multiline numberOfLines={8} style={{ minHeight: 160, textAlignVertical: 'top', fontFamily: 'monospace', fontSize: 12 }} placeholder={t.tsv} /> : null}
          {res?.dryRun && res.ok ? null : <BigButton icon="check-all" label="Check rows" onPress={() => void go(true)} loading={busy} disabled={text.trim().split('\n').length < 2} disabledReason="Paste the heading row and at least one row" />}
        </>
      ) : null}
    </>
  );
}

function ExportTab() {
  useTheme();
  const { data, error, refresh } = useApi<{ kinds: { kind: string; title: string }[] }>('/v1/io/export/kinds');
  const [from, setFrom] = useState<IsoDate>(addDays(todayIST(), -30));
  const [to, setTo] = useState<IsoDate>(todayIST());
  const { run, busy } = useSubmit();
  const open = async (kind: string) => {
    const r = await run(() => api.post<{ url: string }>('/v1/io/export/token', { kind, from, to, month: to.slice(0, 7) }));
    if (r) void Linking.openURL(r.url);
  };
  if (!data) return <Pending error={error} onRetry={refresh} shape={['fields', 'list']} />;
  return (
    <>
      <View className="flex-row gap-2">
        <View className="flex-1"><DateField label="From" value={from} onChange={setFrom} allowPast /></View>
        <View className="flex-1"><DateField label="To" value={to} onChange={setTo} allowPast /></View>
      </View>
      <Card>
        {data.kinds.map((k, i) => (
          <View key={k.kind}>
            {i ? <Divider /> : null}
            <ListRow icon="file-excel-outline" iconBg={color.successSoft} iconColor={color.success} title={k.title} subtitle="Opens as a CSV file for Excel" onPress={busy ? undefined : () => void open(k.kind)} />
          </View>
        ))}
      </Card>
      <AppText variant="caption" tone="muted">Each link works once, for 10 minutes. Payroll and GST use the month of the “To” date.</AppText>
    </>
  );
}
