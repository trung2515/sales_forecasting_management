import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowRight, Boxes, CalendarCheck, CalendarClock, Gauge, Target, TrendingUp } from 'lucide-react';
import { Area, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ALERT_LABEL, cumulativeSeries, monthLabel, ratioLevel, sumTotals, workingDays } from '../../../shared/calc';
import type { Alert, Level } from '../../../shared/types';
import { Card, CustomerTag, Empty, ErrorBox, LevelBadge, PageHeader, ProductCell, ProgressBar, Stat } from '../components/ui';
import { RowDetail } from '../components/RowDetail';
import { useAppState, useBoard, type ComputedRow } from '../lib/app-state';
import { dmy, money, n, pct } from '../lib/format';

function levelFor(projectedPct: number | null, red: number, yellow: number): Level {
  if (projectedPct == null) return 'gray';
  return projectedPct < red ? 'red' : projectedPct < yellow ? 'yellow' : 'green';
}

const compact = (v: number) => (Math.abs(v) >= 1000 ? `${(v / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}k` : String(v));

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

  // Lũy kế thực tế + mục tiêu + đường dự báo từ ngày "tính đến" tới cuối tháng
  const series = useMemo(() => {
    if (!data || !monthId) return [];
    const base = cumulativeSeries(data.rows, data.entries, monthId, data.settings, asOf);
    const wd = new Set(workingDays(monthId, data.settings));
    const idx = base.findIndex((p) => p.date === asOf);
    if (idx < 0) return base.map((p) => ({ ...p, forecast: null as number | null }));
    const cumNow = base[idx].actual ?? 0;
    const remaining = base.slice(idx + 1).filter((p) => wd.has(p.date)).length;
    let k = 0;
    return base.map((p, i) => {
      if (i < idx) return { ...p, forecast: null as number | null };
      if (i > idx && wd.has(p.date)) k++;
      return { ...p, forecast: Math.round(cumNow + (remaining ? ((totals.projected - cumNow) * k) / remaining : 0)) };
    });
  }, [data, monthId, asOf, totals.projected]);

  if (!monthId)
    return (
      <Empty>
        Chưa có tháng nào. Vào{' '}
        <Link to="/import" className="font-medium text-brand-600 underline">
          Import đầu tháng
        </Link>{' '}
        để tải file kế hoạch.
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
  const wdSet = new Set(workingDays(monthId, s));
  const redCount = computed.filter((c) => c.m.level === 'red').length;
  const yellowCount = computed.filter((c) => c.m.level === 'yellow').length;

  return (
    <div className="space-y-5">
      <PageHeader
        title={`Dashboard KPI · ${monthLabel(monthId)}`}
        description={
          <>
            Số liệu tính đến <b className="text-slate-700">{dmy(asOf)}</b> · đã qua <b className="text-slate-700">{pct(timePct)}</b> thời gian (ngày làm việc)
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <Stat
          label={`Hôm nay (${dmy(asOf).slice(0, 5)}) so với chỉ tiêu ngày`}
          value={totals.dayPct == null ? '–' : pct(totals.dayPct, 0)}
          sub={totals.dayPct == null ? 'Chưa nhập sell-in hoặc ngày nghỉ' : `Bán ${n(totals.daySellIn)} / chỉ tiêu ${n(totals.dayTarget)}`}
          level={ratioLevel(totals.dayPct, s)}
          icon={<CalendarCheck size={16} />}
        />
        <Stat
          label="Tiến độ lũy kế đến hôm nay"
          value={pct(totals.cumPct, 0)}
          sub={`${n(totals.sellIn)} / cần ${n(totals.cumTarget)} · cần ~${n(totals.requiredDaily)}/ngày để kịp FC`}
          level={ratioLevel(totals.cumPct, s)}
          icon={<Gauge size={16} />}
        />
        <Stat label="% đạt KPI (số lượng)" value={pct(totals.pct, 1)} sub={`${n(totals.sellIn)} / ${n(totals.fcInternal)} FC nội bộ`} icon={<Target size={16} />} />
        <Stat label="Dự báo cuối tháng (SL)" value={pct(totals.projectedPct, 1)} sub={`≈ ${n(totals.projected)} sản phẩm`} level={lv} icon={<TrendingUp size={16} />} />
        <Stat label="% đạt KPI (giá trị)" value={pct(totals.pctValue, 1)} sub={`${money(totals.sellInValue)} / ${money(totals.fcInternalValue)}`} icon={<Boxes size={16} />} />
        <Stat label="Dự báo cuối tháng (giá trị)" value={pct(totals.projectedPctValue, 1)} sub={`≈ ${money(totals.projectedValue)}`} level={lvV} icon={<CalendarClock size={16} />} />
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <Card title="Tiến độ sell-in" subtitle="Trên: lũy kế so với mục tiêu · Dưới: bán từng ngày so với chỉ tiêu ngày" className="xl:col-span-2">
          <div className="h-64">
            <ResponsiveContainer>
              <ComposedChart data={series} margin={{ left: 0, right: 8, top: 14 }}>
                <defs>
                  <linearGradient id="gActual" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#2f7de1" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="#2f7de1" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} axisLine={{ stroke: '#cbd5e1' }} interval={1} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} tickFormatter={compact} width={48} tickLine={false} axisLine={false} />
                <Tooltip formatter={(v: number, name: string) => [n(v), name]} labelFormatter={(l) => `Ngày ${l}`} contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 }} />
                <ReferenceLine x={asOf.slice(8)} stroke="#94a3b8" strokeDasharray="2 2" label={{ value: 'Tính đến', fontSize: 10, fill: '#64748b', position: 'top' }} />
                <Line dataKey="target" name="Mục tiêu lũy kế" stroke="#94a3b8" strokeDasharray="5 4" dot={false} strokeWidth={1.5} />
                <Area dataKey="actual" name="Thực tế lũy kế" stroke="#2f7de1" strokeWidth={2.5} fill="url(#gActual)" connectNulls={false} dot={{ r: 2 }} />
                <Line dataKey="forecast" name="Dự báo" stroke="#f59e0b" strokeDasharray="4 3" dot={false} strokeWidth={2} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-1 h-20">
            <ResponsiveContainer>
              <BarChart data={series} margin={{ left: 0, right: 8 }}>
                <XAxis dataKey="label" hide />
                <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} tickFormatter={compact} width={48} tickLine={false} axisLine={false} />
                <Tooltip formatter={(v: number) => [n(v), 'Sell-in trong ngày']} labelFormatter={(l) => `Ngày ${l}`} contentStyle={{ borderRadius: 8, fontSize: 12 }} />
                <ReferenceLine y={totals.dayTarget} stroke="#64748b" strokeDasharray="4 3" />
                <Bar dataKey="daily" radius={[3, 3, 0, 0]}>
                  {series.map((p) => {
                    const working = wdSet.has(p.date);
                    const lv = working && p.daily > 0 ? ratioLevel(totals.dayTarget > 0 ? p.daily / totals.dayTarget : null, s) : 'gray';
                    return <Cell key={p.date} fill={{ green: '#34d399', yellow: '#fbbf24', red: '#fb7185', gray: '#cbd5e1' }[lv]} />;
                  })}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 flex flex-wrap gap-4 text-xs text-slate-500">
            <LegendItem color="#2f7de1" label="Thực tế lũy kế" />
            <LegendItem color="#94a3b8" label="Mục tiêu lũy kế" dashed />
            <LegendItem color="#f59e0b" label="Dự báo đến cuối tháng" dashed />
            <LegendItem color="#34d399" label="Ngày đạt" />
            <LegendItem color="#fbbf24" label="Gần đạt" />
            <LegendItem color="#fb7185" label="Không đạt chỉ tiêu ngày" />
            <LegendItem color="#64748b" label="Chỉ tiêu ngày" dashed />
          </div>
        </Card>

        <Card title="Theo khách hàng" subtitle="Sắp xếp theo giá trị FC">
          <div className="space-y-3">
            {byCustomer.map(({ customer, t }) => {
              const l = levelFor(t.projectedPct, s.kpiRedBelow, s.kpiYellowBelow);
              return (
                <div key={customer} className="rounded-lg border border-slate-200 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-800">{customer}</span>
                    <LevelBadge level={l}>Dự báo {pct(t.projectedPct)}</LevelBadge>
                  </div>
                  <div className="mt-2 flex items-center gap-3">
                    <ProgressBar value={t.pct} marker={timePct} className="w-full flex-1" />
                    <span className="w-12 text-right text-sm font-semibold tabular-nums">{pct(t.pct)}</span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap justify-between gap-2 text-xs text-slate-500">
                    <span>
                      {n(t.sellIn)} / {n(t.fcInternal)} SP · {money(t.sellInValue)}
                    </span>
                    <span>
                      {t.red > 0 && <span className="font-medium text-rose-600">{t.red} đỏ</span>}
                      {t.red > 0 && t.yellow > 0 && ' · '}
                      {t.yellow > 0 && <span className="font-medium text-amber-600">{t.yellow} vàng</span>}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      <Card
        title={
          <span className="inline-flex items-center gap-2">
            <AlertTriangle size={16} className="text-amber-500" /> Cần xử lý
          </span>
        }
        subtitle={`${alerts.length} cảnh báo · ${redCount} mã đỏ · ${yellowCount} mã vàng`}
        actions={
          <Link to="/board" className="inline-flex items-center gap-1 text-sm font-medium text-brand-600 hover:underline">
            Bảng quản lý <ArrowRight size={14} />
          </Link>
        }
        bodyClassName="p-0"
      >
        {!alerts.length ? (
          <div className="p-6 text-sm text-slate-500">Không có cảnh báo 🎉</div>
        ) : (
          <div className="max-h-[460px] overflow-auto rounded-b-xl">
            <table className="tbl">
              <thead>
                <tr>
                  <th className="w-28">Mức</th>
                  <th className="w-44">Loại</th>
                  <th className="w-72">Sản phẩm</th>
                  <th className="w-20">Khách</th>
                  <th>Chi tiết</th>
                </tr>
              </thead>
              <tbody>
                {alerts.slice(0, 200).map(({ c, a }, i) => (
                  <tr key={i} className="cursor-pointer" onClick={() => setDetail(c.row.id)}>
                    <td>
                      <LevelBadge level={a.level}>{a.level === 'red' ? 'Nghiêm trọng' : 'Chú ý'}</LevelBadge>
                    </td>
                    <td className="text-xs font-medium text-slate-700">{ALERT_LABEL[a.type]}</td>
                    <td className="max-w-72">
                      <ProductCell code={c.row.productCode} name={c.row.productName} isKey={c.row.isKey} />
                    </td>
                    <td>
                      <CustomerTag name={c.row.customer} />
                    </td>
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

function LegendItem({ color, label, dashed }: { color: string; label: string; dashed?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="inline-block w-5" style={dashed ? { borderTop: `2px dashed ${color}` } : { height: 3, background: color, borderRadius: 2 }} />
      {label}
    </span>
  );
}
