import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CalendarRange, ClipboardList, Factory, Plus, Trash2, X } from 'lucide-react';
import { Bar, CartesianGrid, Cell, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ALERT_LABEL, BATCH_STATUS_LABEL, daySeries, trackDeliveries, type BatchStatus } from '../../../shared/calc';
import type { BatchDTO, Level } from '../../../shared/types';
import { api } from '../lib/api';
import { useAppState, useBoard, type ComputedRow } from '../lib/app-state';
import { cn, dm, money, n, parseNum, pct } from '../lib/format';
import { Button, CustomerTag, DateInput, ErrorBox, Input, LevelBadge, ProgressBar } from './ui';

const LEVEL_TEXT: Record<Level, string> = { green: 'text-emerald-600', yellow: 'text-amber-600', red: 'text-rose-600', gray: 'text-slate-400' };
const LEVEL_FILL: Record<Level, string> = { green: '#34d399', yellow: '#fbbf24', red: '#fb7185', gray: '#cbd5e1' };

const ST_CLS: Record<BatchStatus, string> = {
  early: 'bg-sky-100 text-sky-800',
  on_time: 'bg-emerald-100 text-emerald-800',
  late: 'bg-amber-100 text-amber-900',
  partial: 'bg-slate-100 text-slate-700',
  overdue: 'bg-rose-100 text-rose-700',
  pending: 'bg-slate-100 text-slate-500',
  no_date: 'bg-slate-100 text-slate-500',
};

export function RowDetail({ item, onClose }: { item: ComputedRow; onClose: () => void }) {
  const { row, m } = item;
  const { asOf } = useAppState();
  const { data } = useBoard();
  const qc = useQueryClient();
  const [batches, setBatches] = useState<{ qty: string; date: string; note: string }[]>([]);
  const [note, setNote] = useState(row.note ?? '');

  useEffect(() => {
    setBatches(row.batches.map((b) => ({ qty: String(b.qty), date: b.date ?? '', note: b.note ?? '' })));
    setNote(row.note ?? '');
  }, [row]);

  // Đóng bằng phím Esc
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);

  const entries = useMemo(
    () => (data?.entries ?? []).filter((e) => e.planRowId === row.id).sort((a, b) => a.date.localeCompare(b.date)),
    [data, row.id],
  );
  const track = useMemo(() => trackDeliveries(row, data?.entries ?? [], asOf), [row, data, asOf]);
  const days = useMemo(() => (data ? daySeries(row, data.entries, asOf, data.settings) : []), [row, data, asOf]);
  const chart = days.map((d) => ({
    label: d.date.slice(8),
    sellIn: d.sellIn ?? 0,
    level: d.dayLevel,
    delivered: d.delivered ?? 0,
    stock: d.stock,
    planned: d.planned || null,
  }));

  const save = useMutation({
    mutationFn: async () => {
      const list: BatchDTO[] = batches
        .map((b) => ({ qty: parseNum(b.qty) ?? 0, date: b.date || null, note: b.note || null }))
        .filter((b) => b.qty > 0);
      await api.saveBatches(row.id, list);
      if ((row.note ?? '') !== note) await api.saveRowNote(row.id, note || null);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['board'] }),
  });

  let cumSell = 0;
  let cumDel = 0;

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-slate-900/40 backdrop-blur-[1px]" onClick={onClose}>
      <div className="flex h-full w-full max-w-4xl flex-col bg-slate-50 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        {/* Đầu trang */}
        <div className="border-b border-slate-200 bg-white px-6 py-4">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xl font-bold text-slate-900">{row.productCode}</span>
                {row.isKey && <span className="rounded bg-violet-100 px-1.5 py-0.5 text-[11px] font-bold text-violet-700">KEY</span>}
                <CustomerTag name={row.customer} />
                <LevelBadge level={m.level} />
              </div>
              <div className="mt-1 text-sm text-slate-600">{row.productName}</div>
            </div>
            <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" title="Đóng (Esc)">
              <X size={20} />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-4 overflow-auto p-5">
          {/* Thẻ chỉ số */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi label="FC nội bộ" value={n(row.fcInternal)} sub={`${money(m.fcInternalValue)}${row.fcCustomer ? ` · FC KH ${n(row.fcCustomer)}` : ''}`} accent="border-t-brand-500" />
            <Kpi
              label="Sell-in lũy kế"
              value={n(m.sellInMTD)}
              sub={
                <span className="flex items-center gap-2">
                  <ProgressBar value={m.pct} marker={m.timePct} className="w-full flex-1" /> <b className="text-slate-700">{pct(m.pct)}</b>
                </span>
              }
              accent="border-t-sky-500"
            />
            <Kpi
              label="Dự báo cuối tháng"
              value={<span className={LEVEL_TEXT[m.level]}>{pct(m.projectedPct)}</span>}
              sub={`≈ ${n(m.projected)} SP`}
              accent={m.level === 'red' ? 'border-t-rose-500' : m.level === 'yellow' ? 'border-t-amber-400' : m.level === 'green' ? 'border-t-emerald-500' : 'border-t-slate-300'}
            />
            <Kpi
              label="Tồn hiện tại"
              value={m.stockBase.source === 'none' ? <span className="text-base text-slate-400">chưa nhập</span> : n(m.currentStock)}
              sub={
                <>
                  {m.daysOfCover != null ? `đủ bán ${m.daysOfCover.toFixed(1)} ngày` : 'sổ sách ' + n(m.bookStock)}
                  {m.lastCount && m.lastCount.diff !== 0 && <span className="text-amber-600"> · lệch {n(m.lastCount.diff)}</span>}
                </>
              }
              accent="border-t-violet-500"
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Mini label="Hôm nay / chỉ tiêu ngày" value={m.dayPct == null ? '–' : pct(m.dayPct)} level={m.dayLevel} hint={`chỉ tiêu ${n(m.dayTarget)}/ngày`} />
            <Mini label="Tiến độ lũy kế" value={m.cumPct == null ? '–' : pct(m.cumPct)} level={m.cumLevel} hint={m.requiredDaily != null ? `cần ~${n(m.requiredDaily)}/ngày` : ''} />
            <Mini
              label="Trả hàng / lịch SX"
              value={`${n(m.deliveredMTD)} / ${n(m.plannedProduction)}`}
              level={m.factoryLateQty > 0 ? 'yellow' : 'gray'}
              hint={m.factoryLateQty > 0 ? `thiếu ${n(m.factoryLateQty)} so với lịch` : `${track.summary.done}/${track.summary.batches} đợt xong`}
            />
          </div>

          {/* Cảnh báo */}
          {m.alerts.length > 0 && (
            <div className="space-y-1.5">
              {m.alerts.map((a, i) => (
                <div
                  key={i}
                  className={cn(
                    'flex items-start gap-2 rounded-lg border px-3 py-2 text-sm',
                    a.level === 'red' ? 'border-rose-200 bg-rose-50 text-rose-800' : 'border-amber-200 bg-amber-50 text-amber-900',
                  )}
                >
                  <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                  <span>
                    <b>{ALERT_LABEL[a.type]}:</b> {a.message}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Biểu đồ theo ngày */}
          <Section icon={<CalendarRange size={15} />} title="Diễn biến theo ngày" hint="Cột: bán trong ngày (màu theo chỉ tiêu ngày) · đường cam: tồn kho · cột tím: hàng về">
            <div className="h-52">
              <ResponsiveContainer>
                <ComposedChart data={chart} margin={{ left: 0, right: 4, top: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#64748b' }} tickLine={false} interval={1} />
                  <YAxis yAxisId="q" tick={{ fontSize: 10, fill: '#64748b' }} width={44} tickLine={false} axisLine={false} tickFormatter={(v) => n(v)} />
                  <YAxis yAxisId="s" orientation="right" tick={{ fontSize: 10, fill: '#f97316' }} width={48} tickLine={false} axisLine={false} tickFormatter={(v) => n(v)} />
                  <Tooltip
                    contentStyle={{ borderRadius: 8, fontSize: 12 }}
                    labelFormatter={(l) => `Ngày ${l}`}
                    formatter={(v: number, name: string) => [n(v), name]}
                  />
                  {m.dayTarget > 0 && <ReferenceLine yAxisId="q" y={m.dayTarget} stroke="#64748b" strokeDasharray="4 3" />}
                  <Bar yAxisId="q" dataKey="sellIn" name="Bán" radius={[3, 3, 0, 0]} maxBarSize={14}>
                    {chart.map((c, i) => (
                      <Cell key={i} fill={c.sellIn ? LEVEL_FILL[c.level] : '#e2e8f0'} />
                    ))}
                  </Bar>
                  <Bar yAxisId="q" dataKey="delivered" name="Hàng về" fill="#a78bfa" radius={[3, 3, 0, 0]} maxBarSize={8} />
                  <Line yAxisId="s" dataKey="stock" name="Tồn" stroke="#f97316" strokeWidth={2} dot={false} connectNulls={false} />
                  <Line yAxisId="q" dataKey="planned" name="Lịch SX" stroke="none" dot={{ r: 4, fill: '#fff', stroke: '#7c3aed', strokeWidth: 2 }} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </Section>

          {/* Tiến độ trả hàng */}
          <Section icon={<Factory size={15} />} title="Tiến độ trả hàng so với lịch SX">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Ngày hẹn</th>
                  <th className="num">SL lịch</th>
                  <th className="num">Đã trả</th>
                  <th>Các lần trả</th>
                  <th>Đánh giá</th>
                </tr>
              </thead>
              <tbody>
                {track.batches.map((b, i) => (
                  <tr key={i}>
                    <td className="font-medium">{b.date ? dm(b.date) : '–'}</td>
                    <td className="num">{n(b.qty)}</td>
                    <td className="num">{n(b.delivered)}</td>
                    <td className="text-xs text-slate-600">{b.pieces.map((p) => `${dm(p.date)}: ${n(p.qty)}`).join(' · ') || '–'}</td>
                    <td>
                      <span className={`rounded-md px-1.5 py-0.5 text-xs font-medium ${ST_CLS[b.status]}`}>
                        {BATCH_STATUS_LABEL[b.status]}
                        {b.daysDiff ? ` ${Math.abs(b.daysDiff)} ngày` : ''}
                      </span>
                    </td>
                  </tr>
                ))}
                {!track.batches.length && (
                  <tr>
                    <td colSpan={5} className="text-slate-400">
                      Chưa có lịch SX
                    </td>
                  </tr>
                )}
                {track.extra.length > 0 && (
                  <tr>
                    <td colSpan={5} className="text-xs text-violet-700">
                      Trả ngoài lịch: {track.extra.map((p) => `${dm(p.date)}: ${n(p.qty)}`).join(' · ')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </Section>

          {/* Sửa lịch SX & ghi chú */}
          <Section
            icon={<ClipboardList size={15} />}
            title="Lịch sản xuất & ghi chú"
            actions={
              <Button variant="secondary" className="py-1! text-xs" onClick={() => setBatches([...batches, { qty: '', date: '', note: '' }])}>
                <Plus size={14} /> Thêm đợt
              </Button>
            }
          >
            <div className="space-y-2">
              {batches.map((b, i) => (
                <div key={i} className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5">
                  <span className="w-12 text-xs font-medium text-slate-500">Đợt {i + 1}</span>
                  <Input
                    value={b.qty}
                    placeholder="Số lượng"
                    onChange={(e) => setBatches(batches.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)))}
                    className="w-28 text-right"
                  />
                  <DateInput allowEmpty value={b.date} onCommit={(v) => setBatches(batches.map((x, j) => (j === i ? { ...x, date: v } : x)))} />
                  <Input
                    value={b.note}
                    placeholder="Ghi chú"
                    onChange={(e) => setBatches(batches.map((x, j) => (j === i ? { ...x, note: e.target.value } : x)))}
                    className="min-w-40 flex-1"
                  />
                  <button className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600" title="Xóa đợt" onClick={() => setBatches(batches.filter((_, j) => j !== i))}>
                    <Trash2 size={16} />
                  </button>
                </div>
              ))}
              {!batches.length && <div className="text-sm text-slate-400">Chưa có lịch SX</div>}
            </div>
            <label className="mt-3 block text-sm">
              <span className="text-xs font-medium text-slate-500">Ghi chú cho mã này</span>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={2}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
              />
            </label>
            <div className="mt-2 flex items-center gap-3">
              <Button onClick={() => save.mutate()} disabled={save.isPending}>
                {save.isPending ? 'Đang lưu…' : 'Lưu lịch SX & ghi chú'}
              </Button>
              {save.isSuccess && <span className="text-sm text-emerald-600">Đã lưu</span>}
              <ErrorBox error={save.error} />
            </div>
          </Section>

          {/* Nhật ký nhập liệu */}
          <Section icon={<ClipboardList size={15} />} title="Số liệu đã nhập trong tháng" bodyClassName="p-0">
            <div className="max-h-80 overflow-auto rounded-b-xl">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Ngày</th>
                    <th className="num">Sell-in</th>
                    <th className="num">Lũy kế</th>
                    <th className="num">Tồn MB</th>
                    <th className="num">Tồn MN</th>
                    <th className="num">Tổng tồn</th>
                    <th className="num">Trả TT</th>
                    <th className="num">Lũy kế trả</th>
                    <th>Ghi chú</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((e) => {
                    cumSell += e.sellIn ?? 0;
                    cumDel += e.delivered ?? 0;
                    return (
                      <tr key={e.date} className={e.date > asOf ? 'opacity-50' : ''}>
                        <td className="font-medium">{dm(e.date)}</td>
                        <td className="num">{n(e.sellIn)}</td>
                        <td className="num text-slate-500">{n(cumSell)}</td>
                        <td className="num">{n(e.stockNorth)}</td>
                        <td className="num">{n(e.stockSouth)}</td>
                        <td className="num font-semibold">{n(e.stockActual)}</td>
                        <td className="num">{n(e.delivered)}</td>
                        <td className="num text-slate-500">{n(cumDel)}</td>
                        <td className="text-xs">{e.note}</td>
                      </tr>
                    );
                  })}
                  {!entries.length && (
                    <tr>
                      <td colSpan={9} className="text-slate-400">
                        Chưa nhập số liệu
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Section>
        </div>
      </div>
    </div>
  );
}

function Kpi({ label, value, sub, accent }: { label: string; value: ReactNode; sub?: ReactNode; accent: string }) {
  return (
    <div className={cn('rounded-xl border border-t-4 border-slate-200 bg-white px-3.5 py-3 shadow-sm', accent)}>
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">{value}</div>
      {sub && <div className="mt-1 text-xs text-slate-500">{sub}</div>}
    </div>
  );
}

function Mini({ label, value, level, hint }: { label: string; value: string; level: Level; hint?: string }) {
  const bg: Record<Level, string> = {
    green: 'bg-emerald-50 border-emerald-200',
    yellow: 'bg-amber-50 border-amber-200',
    red: 'bg-rose-50 border-rose-200',
    gray: 'bg-white border-slate-200',
  };
  return (
    <div className={cn('flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5', bg[level])}>
      <div>
        <div className="text-xs text-slate-500">{label}</div>
        {hint && <div className="text-[11px] text-slate-400">{hint}</div>}
      </div>
      <div className={cn('text-lg font-semibold tabular-nums', LEVEL_TEXT[level] === 'text-slate-400' ? 'text-slate-800' : LEVEL_TEXT[level])}>{value}</div>
    </div>
  );
}

function Section({ icon, title, hint, actions, children, bodyClassName }: { icon: ReactNode; title: string; hint?: string; actions?: ReactNode; children: ReactNode; bodyClassName?: string }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <span className="text-brand-600">{icon}</span>
          <h3 className="text-sm font-semibold text-slate-800">{title}</h3>
          {hint && <span className="hidden text-[11px] text-slate-400 md:inline">{hint}</span>}
        </div>
        {actions}
      </header>
      <div className={cn('p-4', bodyClassName)}>{children}</div>
    </section>
  );
}
