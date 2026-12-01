import { Fragment, useMemo, useState } from 'react';
import { daySeries, trackDeliveries, type BatchStatus, type DayCell, type DeliveryTrack } from '../../../shared/calc';
import type { EntryDTO, MonthBoardDTO } from '../../../shared/types';
import type { ComputedRow } from '../lib/app-state';
import { cn, n } from '../lib/format';

type Metric = 'sellIn' | 'stock' | 'delivered';
type Mode = Metric | 'all';

const MODES: { key: Mode; label: string }[] = [
  { key: 'all', label: 'Tất cả' },
  { key: 'sellIn', label: 'Sell-in' },
  { key: 'stock', label: 'Tồn kho' },
  { key: 'delivered', label: 'Trả hàng' },
];
const METRIC_LABEL: Record<Metric, string> = { sellIn: 'Bán', stock: 'Tồn', delivered: 'Trả' };
const WEEKDAY = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

const DELIVERY_CLS: Partial<Record<BatchStatus, string>> = {
  early: 'bg-sky-100 text-sky-800',
  on_time: 'bg-emerald-100 text-emerald-800',
  late: 'bg-amber-100 text-amber-900',
};

interface RowData {
  item: ComputedRow;
  days: DayCell[];
  track: DeliveryTrack;
  /** Ngày có đợt SX quá hạn chưa trả đủ */
  overdueDates: Set<string>;
}

export function BoardTimeline({ rows, board, asOf, onOpen }: { rows: ComputedRow[]; board: MonthBoardDTO; asOf: string; onOpen: (id: number) => void }) {
  const [mode, setMode] = useState<Mode>('all');
  const metrics: Metric[] = mode === 'all' ? ['sellIn', 'stock', 'delivered'] : [mode];

  const data = useMemo<RowData[]>(() => {
    const entries: EntryDTO[] = board.entries;
    return rows.map((item) => {
      const track = trackDeliveries(item.row, entries, asOf);
      const overdueDates = new Set(track.batches.filter((b) => b.status === 'overdue' && b.date).map((b) => b.date!));
      return { item, days: daySeries(item.row, entries, asOf, board.settings), track, overdueDates };
    });
  }, [rows, board, asOf]);

  const dates = data[0]?.days ?? [];
  const totals = useMemo(() => {
    const sum = (k: 'sellIn' | 'delivered' | 'planned') => dates.map((_, i) => data.reduce((t, r) => t + (r.days[i][k] ?? 0), 0));
    const stock = dates.map((d, i) => (d.future ? null : data.reduce((t, r) => t + Math.max(0, r.days[i].stock ?? 0), 0)));
    return { sellIn: sum('sellIn'), delivered: sum('delivered'), planned: sum('planned'), stock };
  }, [data, dates]);

  if (!data.length) return <div className="p-6 text-sm text-slate-500">Không có dòng nào.</div>;

  const dayHead = (d: DayCell) => (
    <th
      key={d.date}
      className={cn('num w-14! min-w-14 px-1! text-center!', !d.working && 'bg-slate-200!', d.date === asOf && 'bg-sky-200! text-sky-900!')}
      title={d.date.split('-').reverse().join('/')}
    >
      <div className="text-[11px] leading-tight">{d.date.slice(8)}</div>
      <div className="text-[10px] font-normal leading-tight text-slate-500">{WEEKDAY[new Date(d.date + 'T00:00:00').getDay()]}</div>
    </th>
  );

  const cellBase = (d: DayCell) =>
    cn('num px-1! py-1! text-xs tabular-nums', !d.working && 'bg-slate-50', d.future && 'text-slate-300', d.date === asOf && 'bg-sky-50');

  const renderCell = (r: RowData, d: DayCell, metric: Metric) => {
    if (metric === 'sellIn') {
      return <td key={d.date} className={cellBase(d)}>{d.sellIn ? n(d.sellIn) : ''}</td>;
    }
    if (metric === 'stock') {
      const v = d.stock;
      return (
        <td
          key={d.date}
          className={cn(cellBase(d), v != null && v <= 0 && !d.future && 'bg-rose-50 text-rose-700', d.stockCounted && 'font-semibold text-slate-900')}
          title={d.stockCounted ? 'Tồn kiểm thực tế' : 'Tồn sổ sách (tính từ lần kiểm gần nhất)'}
        >
          {v == null ? '' : n(v)}
          {d.stockCounted && <span className="ml-0.5 text-[8px] text-sky-600">●</span>}
        </td>
      );
    }
    // Trả hàng
    const st = d.delivered ? r.track.byDate[d.date] : undefined;
    const overdue = r.overdueDates.has(d.date);
    return (
      <td
        key={d.date}
        className={cn(
          cellBase(d),
          'relative',
          d.planned > 0 && 'outline outline-1 -outline-offset-1 outline-dashed outline-violet-400',
          overdue && !d.delivered && 'bg-rose-100 text-rose-700',
        )}
        title={[
          d.planned ? `Lịch SX: ${n(d.planned)}` : '',
          d.delivered ? `Trả thực tế: ${n(d.delivered)}${st ? ` (${st === 'early' ? 'sớm' : st === 'late' ? 'trễ' : 'đúng hạn'})` : ''}` : '',
          overdue ? 'Đợt này quá hạn, chưa trả đủ' : '',
        ]
          .filter(Boolean)
          .join('\n')}
      >
        {d.planned > 0 && <div className="text-[9px] leading-none text-violet-600">KH {n(d.planned)}</div>}
        {d.delivered ? (
          <span className={cn('rounded px-1', st && DELIVERY_CLS[st])}>{n(d.delivered)}</span>
        ) : overdue ? (
          <span className="text-[10px]">chưa trả</span>
        ) : (
          ''
        )}
      </td>
    );
  };

  const rowTotal = (r: RowData, metric: Metric) => {
    if (metric === 'sellIn') return n(r.item.m.sellInMTD);
    if (metric === 'delivered') return `${n(r.item.m.deliveredMTD)} / ${n(r.item.m.plannedProduction)}`;
    return n(r.item.m.currentStock);
  };

  const totalRow = (metric: Metric) => (
    <tr key={'t' + metric} className="bg-slate-100 font-semibold">
      <td className="sticky left-0 z-10 bg-slate-100 text-xs">TỔNG</td>
      <td className="sticky left-[180px] z-10 bg-slate-100 text-xs text-slate-600">{METRIC_LABEL[metric]}</td>
      {dates.map((d, i) => {
        const v = metric === 'sellIn' ? totals.sellIn[i] : metric === 'stock' ? totals.stock[i] : totals.delivered[i];
        const planned = metric === 'delivered' ? totals.planned[i] : 0;
        return (
          <td key={d.date} className={cellBase(d)} title={planned ? `Lịch SX: ${n(planned)}` : undefined}>
            {planned > 0 && <div className="text-[9px] font-normal leading-none text-violet-600">KH {n(planned)}</div>}
            {v ? n(v) : ''}
          </td>
        );
      })}
      <td className="num bg-slate-100 text-xs">
        {metric === 'sellIn'
          ? n(data.reduce((t, r) => t + r.item.m.sellInMTD, 0))
          : metric === 'delivered'
            ? `${n(data.reduce((t, r) => t + r.item.m.deliveredMTD, 0))} / ${n(data.reduce((t, r) => t + r.item.m.plannedProduction, 0))}`
            : n(data.reduce((t, r) => t + Math.max(0, r.item.m.currentStock), 0))}
      </td>
    </tr>
  );

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex overflow-hidden rounded-md border border-slate-300">
          {MODES.map((m) => (
            <button
              key={m.key}
              onClick={() => setMode(m.key)}
              className={cn('px-3 py-1 text-sm', mode === m.key ? 'bg-sky-700 text-white' : 'bg-white text-slate-600 hover:bg-slate-50')}
            >
              {m.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-3 w-5 outline outline-1 outline-dashed outline-violet-400" /> Ngày có lịch SX (KH)
          </span>
          <span className="rounded bg-sky-100 px-1 text-sky-800">Trả sớm</span>
          <span className="rounded bg-emerald-100 px-1 text-emerald-800">Đúng hạn</span>
          <span className="rounded bg-amber-100 px-1 text-amber-900">Trả trễ</span>
          <span className="rounded bg-rose-100 px-1 text-rose-700">Quá hạn chưa trả</span>
          <span>
            <b>Tồn đậm ●</b> = kiểm thực tế, chữ thường = sổ sách
          </span>
          <span className="rounded bg-slate-200 px-1">Ngày nghỉ</span>
        </div>
      </div>

      <div className="max-h-[calc(100vh-230px)] overflow-auto rounded border border-slate-200">
        <table className="tbl border-separate border-spacing-0">
          <thead>
            <tr>
              <th className="sticky left-0 z-30 w-[180px] min-w-[180px] bg-slate-100">Mã hàng</th>
              <th className="sticky left-[180px] z-30 w-12 min-w-12 bg-slate-100" />
              {dates.map(dayHead)}
              <th className="num min-w-24">Lũy kế / Hiện tại</th>
            </tr>
          </thead>
          <tbody>
            {metrics.map(totalRow)}
            {data.map((r) => (
              <Fragment key={r.item.row.id}>
                {metrics.map((metric, mi) => (
                  <tr
                    key={metric}
                    className={cn('cursor-pointer', mi === metrics.length - 1 && metrics.length > 1 && '[&>td]:border-b-slate-300')}
                    onClick={() => onOpen(r.item.row.id)}
                  >
                    {mi === 0 && (
                      <td rowSpan={metrics.length} className="sticky left-0 z-10 w-[180px] max-w-[180px] bg-white align-top" title={r.item.row.productName}>
                        <div className="font-mono text-xs">
                          {r.item.row.productCode}
                          {r.item.row.isKey && <span className="ml-1 text-[10px] text-violet-600">★</span>}
                        </div>
                        <div className="truncate text-[11px] text-slate-500">{r.item.row.productName}</div>
                        <div className="text-[10px] text-slate-400">
                          {r.item.row.customer} · FC {n(r.item.row.fcInternal)}
                        </div>
                      </td>
                    )}
                    <td className="sticky left-[180px] z-10 bg-white text-[11px] text-slate-500">{METRIC_LABEL[metric]}</td>
                    {r.days.map((d) => renderCell(r, d, metric))}
                    <td className="num text-xs font-medium">{rowTotal(r, metric)}</td>
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
