import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ALERT_LABEL, cumulativeSeries, monthLabel, sumTotals } from '../../../shared/calc';
import type { Alert, Level } from '../../../shared/types';
import { Card, Empty, ErrorBox, LevelBadge, ProgressBar, Stat } from '../components/ui';
import { RowDetail } from '../components/RowDetail';
import { useAppState, useBoard, type ComputedRow } from '../lib/app-state';
import { dmy, money, n, pct } from '../lib/format';

function levelFor(projectedPct: number | null, red: number, yellow: number): Level {
  if (projectedPct == null) return 'gray';
  return projectedPct < red ? 'red' : projectedPct < yellow ? 'yellow' : 'green';
}

export function DashboardPage() {
  const { monthId, asOf } = useAppState();
  const { data, computed, isLoading, error } = useBoard();
  const [detail, setDetail] = useState<number | null>(null);

  const totals = useMemo(() => sumTotals(computed), [computed]);
  const byCustomer = useMemo(() => {
    const g = new Map<string, ComputedRow[]>();
    for (const c of computed) g.set(c.row.customer, [...(g.get(c.row.customer) ?? []), c]);
    return [...g.entries()].map(([customer, items]) => ({ customer, t: sumTotals(items) })).sort((a, b) => b.t.fcInternalValue - a.t.fcInternalValue);
  }, [computed]);
  const alerts = useMemo(() => {
    const list: { c: ComputedRow; a: Alert }[] = [];
    for (const c of computed) for (const a of c.m.alerts) list.push({ c, a });
    const rank = { red: 0, yellow: 1, green: 2, gray: 3 };
    return list.sort((x, y) => rank[x.a.level] - rank[y.a.level] || y.c.m.fcInternalValue - x.c.m.fcInternalValue);
  }, [computed]);
  const series = useMemo(
    () => (data && monthId ? cumulativeSeries(data.rows, data.entries, monthId, data.settings, asOf) : []),
    [data, monthId, asOf],
  );

  if (!monthId)
    return (
      <Empty>
        Chưa có tháng nào. Vào <Link to="/import" className="text-sky-700 underline">Import đầu tháng</Link> để tải 2 file Excel.
      </Empty>
    );
  if (isLoading) return <div className="text-sm text-slate-500">Đang tải…</div>;
  if (error) return <ErrorBox error={error} />;
  if (!data) return null;
  const s = data.settings;
  const timePct = computed[0]?.m.timePct ?? 0;
  const lv = levelFor(totals.projectedPct, s.kpiRedBelow, s.kpiYellowBelow);
  const lvV = levelFor(totals.projectedPctValue, s.kpiRedBelow, s.kpiYellowBelow);
  const detailRow = computed.find((c) => c.row.id === detail);

  return (
    <div className="space-y-5">
      <div className="flex items-baseline gap-3">
        <h1 className="text-xl font-semibold">{monthLabel(monthId)}</h1>
        <span className="text-sm text-slate-500">tính đến {dmy(asOf)} · đã qua {pct(timePct)} thời gian (ngày làm việc)</span>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="% đạt (số lượng)" value={pct(totals.pct, 1)} sub={`${n(totals.sellIn)} / ${n(totals.fcInternal)} FC nội bộ`} />
        <Stat label="Dự báo cuối tháng (SL)" value={pct(totals.projectedPct, 1)} sub={`${n(totals.projected)} sản phẩm`} level={lv} />
        <Stat label="% đạt (giá trị)" value={pct(totals.pctValue, 1)} sub={`${money(totals.sellInValue)} / ${money(totals.fcInternalValue)}`} />
        <Stat label="Dự báo cuối tháng (giá trị)" value={pct(totals.projectedPctValue, 1)} sub={money(totals.projectedValue)} level={lvV} />
      </div>

      <div className="grid gap-5 xl:grid-cols-5">
        <Card title="Sell-in lũy kế so với mục tiêu FC nội bộ" className="xl:col-span-3">
          <div className="h-72">
            <ResponsiveContainer>
              <ComposedChart data={series} margin={{ left: 10, right: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis yAxisId="l" tick={{ fontSize: 11 }} tickFormatter={(v) => n(v)} width={70} />
                <YAxis yAxisId="r" orientation="right" tick={{ fontSize: 11 }} tickFormatter={(v) => n(v)} width={60} />
                <Tooltip formatter={(v: number) => n(v)} labelFormatter={(l) => `Ngày ${l}`} />
                <Legend />
                <Bar yAxisId="r" dataKey="daily" name="Sell-in trong ngày" fill="#bae6fd" />
                <Line yAxisId="l" dataKey="target" name="Mục tiêu lũy kế" stroke="#94a3b8" strokeDasharray="5 4" dot={false} />
                <Line yAxisId="l" dataKey="actual" name="Thực tế lũy kế" stroke="#0369a1" strokeWidth={2} dot={false} connectNulls={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card title="Theo khách hàng" className="xl:col-span-2">
          <table className="tbl w-full">
            <thead>
              <tr>
                <th>Khách</th>
                <th className="num">FC nội bộ</th>
                <th className="num">Sell-in</th>
                <th>% đạt</th>
                <th className="num">Dự báo</th>
                <th className="num">Cảnh báo</th>
              </tr>
            </thead>
            <tbody>
              {byCustomer.map(({ customer, t }) => (
                <tr key={customer}>
                  <td className="font-medium">{customer}</td>
                  <td className="num">{n(t.fcInternal)}</td>
                  <td className="num">{n(t.sellIn)}</td>
                  <td>
                    <div className="flex items-center gap-2">
                      <ProgressBar value={t.pct} marker={timePct} />
                      <span className="text-xs tabular-nums">{pct(t.pct)}</span>
                    </div>
                  </td>
                  <td className="num">
                    <LevelBadge level={levelFor(t.projectedPct, s.kpiRedBelow, s.kpiYellowBelow)}>{pct(t.projectedPct)}</LevelBadge>
                  </td>
                  <td className="num text-xs">
                    {t.red > 0 && <span className="text-rose-600">{t.red} đỏ</span>} {t.yellow > 0 && <span className="text-amber-600">{t.yellow} vàng</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>

      <Card
        title={`Cần xử lý (${alerts.length} cảnh báo trên ${computed.filter((c) => c.m.alerts.length).length} mã)`}
        actions={<Link to="/board" className="text-sm text-sky-700 hover:underline">Xem bảng quản lý →</Link>}
      >
        {!alerts.length ? (
          <div className="text-sm text-slate-500">Không có cảnh báo 🎉</div>
        ) : (
          <div className="max-h-[480px] overflow-auto">
            <table className="tbl w-full">
              <thead>
                <tr>
                  <th>Mức</th>
                  <th>Loại</th>
                  <th>Khách</th>
                  <th>Mã hàng</th>
                  <th>Tên hàng</th>
                  <th>Chi tiết</th>
                </tr>
              </thead>
              <tbody>
                {alerts.slice(0, 200).map(({ c, a }, i) => (
                  <tr key={i} className="cursor-pointer" onClick={() => setDetail(c.row.id)}>
                    <td>
                      <LevelBadge level={a.level}>{a.level === 'red' ? 'Đỏ' : 'Vàng'}</LevelBadge>
                    </td>
                    <td className="text-xs">{ALERT_LABEL[a.type]}</td>
                    <td>{c.row.customer}</td>
                    <td className="font-mono text-xs">{c.row.productCode}</td>
                    <td className="max-w-72 truncate" title={c.row.productName}>{c.row.productName}</td>
                    <td className="whitespace-normal text-xs text-slate-600">{a.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {detailRow && <RowDetail item={detailRow} onClose={() => setDetail(null)} />}
    </div>
  );
}
