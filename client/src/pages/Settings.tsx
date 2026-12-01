import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { monthLabel } from '../../../shared/calc';
import type { Settings } from '../../../shared/types';
import { Button, Card, ErrorBox, Input, PageHeader } from '../components/ui';
import { api } from '../lib/api';
import { useAppState } from '../lib/app-state';
import { dmy } from '../lib/format';

const WEEKDAYS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

function parseHolidays(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split(/[\n,;]+/)) {
    const s = raw.trim();
    let m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) {
      out.push(s);
      continue;
    }
    m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (m) out.push(`${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`);
  }
  return [...new Set(out)].sort();
}

export function SettingsPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['settings'], queryFn: api.settings });
  const [s, setS] = useState<Settings | null>(null);
  const [holidays, setHolidays] = useState('');
  const { months } = useAppState();

  useEffect(() => {
    if (q.data) {
      setS(q.data);
      setHolidays(q.data.holidays.map(dmy).join('\n'));
    }
  }, [q.data]);

  const save = useMutation({
    mutationFn: () => api.saveSettings({ ...s!, holidays: parseHolidays(holidays) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['settings'] });
      qc.invalidateQueries({ queryKey: ['board'] });
    },
  });
  const del = useMutation({
    mutationFn: (id: string) => api.deleteMonth(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['months'] }),
  });

  if (!s) return <div className="text-sm text-slate-500">Đang tải…</div>;
  const pctField = (label: string, key: keyof Settings, hint: string) => (
    <label className="block text-sm">
      <span className="text-slate-600">{label}</span>
      <div className="mt-1 flex items-center gap-1">
        <Input
          type="number"
          value={Math.round((s[key] as number) * 100)}
          onChange={(e) => setS({ ...s, [key]: Number(e.target.value) / 100 })}
          className="w-24 text-right"
        />
        %
      </div>
      <span className="text-xs text-slate-400">{hint}</span>
    </label>
  );

  return (
    <div className="max-w-4xl space-y-5">
      <PageHeader title="Cài đặt" description="Ngày làm việc, ngưỡng cảnh báo và quản lý dữ liệu các tháng." />
      <Card title="Ngày làm việc">
        <div className="flex flex-wrap gap-3">
          {WEEKDAYS.map((w, i) => (
            <label key={i} className="flex items-center gap-1.5 text-sm">
              <input
                type="checkbox"
                checked={s.workWeekdays.includes(i)}
                onChange={(e) =>
                  setS({ ...s, workWeekdays: e.target.checked ? [...s.workWeekdays, i].sort() : s.workWeekdays.filter((d) => d !== i) })
                }
              />
              {w}
            </label>
          ))}
        </div>
        <label className="mt-4 block text-sm">
          <span className="text-slate-600">Ngày nghỉ lễ (mỗi dòng một ngày, dạng dd/mm/yyyy)</span>
          <textarea value={holidays} onChange={(e) => setHolidays(e.target.value)} rows={4} className="mt-1 block w-64 rounded-md border border-slate-300 px-2 py-1.5 font-mono text-sm" />
        </label>
        <p className="mt-2 text-xs text-slate-500">% thời gian và tốc độ bán/ngày được tính theo ngày làm việc.</p>
      </Card>

      <Card title="Ngưỡng đánh giá & cảnh báo">
        <div className="grid gap-5 md:grid-cols-3">
          {pctField('Đỏ khi dự báo cuối tháng dưới', 'kpiRedBelow', 'so với FC nội bộ')}
          {pctField('Vàng khi dự báo cuối tháng dưới', 'kpiYellowBelow', 'so với FC nội bộ')}
          {pctField('Ngày / lũy kế: Đạt (xanh) khi ≥', 'dayGoodAt', 'so với chỉ tiêu ngày = FC ÷ số ngày làm việc')}
          {pctField('Ngày / lũy kế: Không đạt (đỏ) khi <', 'dayWarnAt', 'ở giữa 2 ngưỡng là vàng; lũy kế dưới ngưỡng này sẽ cảnh báo')}
          {pctField('Cảnh báo chậm tiến độ mức đỏ khi lũy kế <', 'paceRedBelow', 'so với chỉ tiêu lũy kế đến hôm nay')}
          <label className="block text-sm">
            <span className="text-slate-600">Bắt đầu cảnh báo KPI sau</span>
            <div className="mt-1 flex items-center gap-1">
              <Input type="number" value={s.minDaysForKpiAlert} onChange={(e) => setS({ ...s, minDaysForKpiAlert: Number(e.target.value) })} className="w-24 text-right" />
              ngày làm việc
            </div>
            <span className="text-xs text-slate-400">tránh báo đỏ hàng loạt đầu tháng</span>
          </label>
          {pctField('Cảnh báo lệch kho khi vượt', 'stockDiffPct', 'chênh lệch tồn thực tế / sổ sách')}
          <label className="block text-sm">
            <span className="text-slate-600">…và lệch tối thiểu</span>
            <div className="mt-1 flex items-center gap-1">
              <Input type="number" value={s.stockDiffMinQty} onChange={(e) => setS({ ...s, stockDiffMinQty: Number(e.target.value) })} className="w-24 text-right" />
              sản phẩm
            </div>
          </label>
        </div>
      </Card>

      <div className="flex items-center gap-3">
        <Button onClick={() => save.mutate()} disabled={save.isPending}>
          {save.isPending ? 'Đang lưu…' : 'Lưu cài đặt'}
        </Button>
        {save.isSuccess && <span className="text-sm text-emerald-600">Đã lưu</span>}
        <ErrorBox error={save.error} />
      </div>

      <Card title="Dữ liệu các tháng">
        <table className="tbl w-full">
          <thead>
            <tr>
              <th>Tháng</th>
              <th className="num">Số dòng</th>
              <th>Import gần nhất</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {months.map((m) => (
              <tr key={m.id}>
                <td>{monthLabel(m.id)}</td>
                <td className="num">{m.rows}</td>
                <td className="text-xs text-slate-500">{m.lastImport ? `${new Date(m.lastImport.at).toLocaleString('vi-VN')} – ${m.lastImport.files}` : '–'}</td>
                <td className="text-right">
                  <Button
                    variant="ghost"
                    className="text-rose-600"
                    onClick={() => {
                      if (confirm(`Xóa toàn bộ kế hoạch và số liệu đã nhập của ${monthLabel(m.id)}? Không thể hoàn tác.`)) del.mutate(m.id);
                    }}
                  >
                    Xóa
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
