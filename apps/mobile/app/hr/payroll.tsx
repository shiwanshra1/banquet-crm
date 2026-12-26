import { useState } from 'react';
import { Share, View } from 'react-native';
import { todayIST } from '@atithi/shared';
import { AppText, BigButton, Card, KeyValue, Pending, Screen, Segmented } from '@/components';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/store';
import { formatINR, many, monthLabel } from '@/lib/format';
import { useSubmit } from '@/lib/useSubmit';
import type { PayrollRow } from '@/lib/types';

const shift = (ym: string, d: number) => {
  let y = Number(ym.slice(0, 4));
  let m = Number(ym.slice(5, 7)) + d;
  if (m < 1) { m = 12; y -= 1; }
  if (m > 12) { m = 1; y += 1; }
  return `${y}-${String(m).padStart(2, '0')}`;
};

/** Monthly payroll from attendance. Share as CSV to open in Excel / Google Sheets or send to the accountant. */
export default function Payroll() {
  const { org } = useSession();
  const thisMonth = todayIST().slice(0, 7);
  const [month, setMonth] = useState(shift(thisMonth, 0));
  const { data, error, refresh } = useApi<{ month: string; workDays: number; rows: PayrollRow[]; totalPaise: number; netTotalPaise: number }>(`/v1/hr/payroll?month=${month}`);
  const { run, busy } = useSubmit();
  const exportCsv = async () => {
    const r = await run(() => api.get<{ csv: string }>(`/v1/hr/payroll?month=${month}&format=csv`));
    if (r) await Share.share({ message: r.csv, title: `Payroll ${month}` });
  };
  const slip = (r: PayrollRow) => {
    const rows = [`${org?.name ?? ''} · Salary slip`, `${r.name}${r.title ? `, ${r.title}` : ''}`, monthLabel(Number(month.slice(0, 4)), Number(month.slice(5, 7))), '',
      `Paid days: ${r.paidDays}`, r.hours ? `Hours: ${r.hours}` : '', `Earned: ${formatINR(r.payPaise)}`, r.advancePaise ? `Advance taken back: ${formatINR(r.advancePaise)}` : '', `To pay: ${formatINR(r.netPaise)}`];
    void Share.share({ message: rows.filter((x, i) => x || i === 3).join('\n') });
  };
  const opts = [shift(thisMonth, -2), shift(thisMonth, -1), thisMonth].map((m) => ({ value: m, label: monthLabel(Number(m.slice(0, 4)), Number(m.slice(5, 7))) }));
  return (
    <Screen title="Payroll" footer={<BigButton icon="file-delimited-outline" label="Share as CSV (Excel)" onPress={exportCsv} loading={busy} />}>
      <Segmented options={opts} value={month} onChange={setMonth} />
      {!data ? <Pending error={error} onRetry={refresh} shape={['total', 'slips']} /> : (
        <>
          <Card quiet>
            <AppText variant="tag" tone="muted" caps>Total to pay</AppText>
            <AppText variant="display" weight="bold">{formatINR(data.netTotalPaise)}</AppText>
            <AppText variant="caption" tone="muted">Monthly salaries are counted over {data.workDays} working days. A half day counts as ½.</AppText>
          </Card>
          {data.rows.map((r) => (
            <Card key={r.staffId} title={r.name} tag={r.title || r.payType} right={<AppText variant="title" weight="bold">{formatINR(r.netPaise)}</AppText>}>
              <View className="flex-row flex-wrap gap-x-4">
                <AppText variant="caption" tone="muted">Present {r.present}</AppText>
                {r.halfDays ? <AppText variant="caption" tone="muted">Half {r.halfDays}</AppText> : null}
                {r.leave ? <AppText variant="caption" tone="muted">Leave {r.leave}</AppText> : null}
                <AppText variant="caption" tone="muted">Paid days {r.paidDays}</AppText>
                {r.hours ? <AppText variant="caption" tone="muted">{r.hours} h</AppText> : null}
                {r.lateDays ? <AppText variant="caption" tone="warning">Late {many(r.lateDays, 'day')}</AppText> : null}
                {r.extraHours ? <AppText variant="caption" tone="success">Extra {r.extraHours} h</AppText> : null}
                {r.missingOut ? <AppText variant="caption" tone="danger">No check-out on {many(r.missingOut, 'day')}</AppText> : null}
              </View>
              <KeyValue k={r.payType === 'monthly' ? 'Salary' : r.payType === 'daily' ? 'Per day' : 'Per hour'} v={formatINR(r.ratePaise)} />
              {r.advancePaise ? <KeyValue k="Advance taken back" v={`− ${formatINR(r.advancePaise)}`} /> : null}
              <View className="mt-2"><BigButton compact variant="soft" icon="share-variant" label="Send salary slip" onPress={() => slip(r)} /></View>
            </Card>
          ))}
          {!data.rows.length ? <AppText tone="muted">No attendance this month yet.</AppText> : null}
        </>
      )}
    </Screen>
  );
}
