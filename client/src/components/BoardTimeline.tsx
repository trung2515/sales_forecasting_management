import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { daySeries, ratioLevel, trackDeliveries, type BatchStatus, type DayCell, type DeliveryTrack } from '../../../shared/calc';
import type { EntryDTO, Level, MonthBoardDTO } from '../../../shared/types';
import type { ComputedRow } from '../lib/app-state';
import { cn, n } from '../lib/format';
import { Button, Segmented } from './ui';
import { ChevronLeft, ChevronRight, LocateFixed } from 'lucide-react';

type Metric = 'sellIn' | 'stock' | 'delivered';
type Mode = Metric | 'all';

const MODES: { key: Mode; label: string }[] = [
  { key: 'all', label: 'Tất cả' },
  { key: 'sellIn', label: 'Sell-in' },
  { key: 'stock', label: 'Tồn kho' },
  { key: 'delivered', label: 'Trả hàng' },
];
const METRIC_LABEL: Record<Metric, string> = { sellIn: 'Bán', stock: 'Tồn', delivered: 'Trả' };
const METRIC_PILL: Record<Metric, string> = {
  sellIn: 'bg-brand-100 text-brand-800',
  stock: 'bg-sky-100 text-sky-800',
  delivered: 'bg-violet-100 text-violet-800',
};
const metricPill = (m: Metric) => <span className={`inline-block w-9 rounded-md py-0.5 text-center text-[11px] font-semibold ${METRIC_PILL[m]}`}>{METRIC_LABEL[m]}</span>;
const WEEKDAY = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

const DAY_CLS: Record<Level, string> = {
  green: 'bg-emerald-100 text-emerald-800',
  yellow: 'bg-amber-100 text-amber-900',
  red: 'bg-rose-100 text-rose-700',
  gray: '',
};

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
  const scroller = useRef<HTMLDivElement>(null);
  const STICKY_W = 312; // Mã hàng 180 + FC 76 + nhãn 56

  /** Cuộn ngang để cột ngày `iso` nằm ngay sau phần cột cố định bên trái */
  const scrollToDate = (iso: string, smooth = true) => {
    const el = scroller.current;
    const th = el?.querySelector<HTMLElement>(`th[data-date="${iso}"]`);
    if (!el || !th) return;
    el.scrollTo({ left: Math.max(0, th.offsetLeft - STICKY_W), behavior: smooth ? 'smooth' : 'auto' });
  };
  const scrollDays = (n: number) => scroller.current?.scrollBy({ left: n * 56, behavior: 'smooth' });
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

  const totalDayTarget = data.reduce((t, r) => t + r.item.m.dayTarget, 0);
  const totalFc = data.reduce((t, r) => t + r.item.row.fcInternal, 0);

  // Mở bảng: tự cuộn tới vài ngày trước ngày "tính đến"
  useEffect(() => {
    const d = new Date(asOf + 'T00:00:00');
    d.setDate(d.getDate() - 3);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const t = setTimeout(() => scrollToDate(iso.startsWith(asOf.slice(0, 7)) ? iso : asOf.slice(0, 8) + '01', false), 50);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asOf, data.length > 0]);

  if (!data.length) return <div className="p-6 text-sm text-slate-500">Không có dòng nào.</div>;

  const dayHead = (d: DayCell) => (
    <th
      key={d.date}
      data-date={d.date}
      className={cn('num w-14! min-w-14 px-1! text-center!', !d.working && 'bg-slate-200!', d.date === asOf && 'bg-brand-200! text-brand-900!')}
      title={d.date.split('-').reverse().join('/')}
    >
      <div className="text-[11px] leading-tight">{d.date.slice(8)}</div>
      <div className="text-[10px] font-normal leading-tight text-slate-500">{WEEKDAY[new Date(d.date + 'T00:00:00').getDay()]}</div>
    </th>
  );

  const cellBase = (d: DayCell) =>
    cn('num px-1! py-1! text-xs tabular-nums', !d.working && 'bg-slate-50', d.future && 'text-slate-300', d.date === asOf && 'bg-brand-50');

  const renderCell = (r: RowData, d: DayCell, metric: Metric) => {
    if (metric === 'sellIn') {
      return (
        <td
          key={d.date}
          className={cellBase(d)}
          title={d.dayPct != null ? `Bán ${n(d.sellIn)} = ${Math.round(d.dayPct * 100)}% chỉ tiêu ngày (${n(r.item.m.dayTarget)})` : undefined}
        >
          {d.sellIn != null ? <span className={cn('rounded px-1', DAY_CLS[d.dayLevel])}>{n(d.sellIn)}</span> : ''}
        </td>
      );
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
          d.delivered ? `Trả thực tế: ${n(d.delivered)} (${st ? (st === 'early' ? 'trả sớm' : st === 'late' ? 'trả trễ' : 'đúng hạn') : 'ngoài lịch SX'})` : '',
          overdue ? 'Đợt này quá hạn, chưa trả đủ' : '',
        ]
          .filter(Boolean)
          .join('\n')}
      >
        {d.planned > 0 && <div className="text-[9px] leading-none text-violet-600">{n(d.planned)}</div>}
        {d.delivered ? (
          <span className={cn('rounded px-1', st ? DELIVERY_CLS[st] : 'bg-violet-100 text-violet-800')}>{n(d.delivered)}</span>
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

  const totalRow = (metric: Metric, mi: number) => (
    <tr key={'t' + metric} className={cn('font-semibold [&>td]:bg-brand-50', mi === metrics.length - 1 && '[&>td]:border-b-2 [&>td]:border-b-brand-300')}>
      {mi === 0 && (
        <td rowSpan={metrics.length} className="sticky left-0 z-10 w-[180px] min-w-[180px] align-middle text-sm font-bold tracking-wide text-brand-900">
          TỔNG CỘNG
          <div className="text-[11px] font-normal text-brand-700">{data.length} mã</div>
        </td>
      )}
      {mi === 0 && (
        <td rowSpan={metrics.length} className="num sticky left-[180px] z-10 w-[76px] min-w-[76px] px-2! align-middle">
          <div className="text-sm font-bold text-brand-900">{n(totalFc)}</div>
          <div className="text-[10px] font-normal text-brand-700">{n(totalDayTarget)}/ngày</div>
        </td>
      )}
      <td className="sticky left-[256px] z-10 w-14 min-w-14 border-r border-slate-300 text-center">{metricPill(metric)}</td>
      {dates.map((d, i) => {
        const v = metric === 'sellIn' ? totals.sellIn[i] : metric === 'stock' ? totals.stock[i] : totals.delivered[i];
        const planned = metric === 'delivered' ? totals.planned[i] : 0;
        const anyEntered = metric === 'sellIn' && data.some((r) => r.days[i].dayPct != null);
        const dayRatio = anyEntered && totalDayTarget > 0 ? totals.sellIn[i] / totalDayTarget : null;
        return (
          <td key={d.date} className={cellBase(d)} title={planned ? `Lịch SX: ${n(planned)}` : dayRatio != null ? `${Math.round(dayRatio * 100)}% chỉ tiêu ngày (${n(totalDayTarget)})` : undefined}>
            {planned > 0 && <div className="text-[9px] font-normal leading-none text-violet-600">{n(planned)}</div>}
            {v ? <span className={cn('rounded px-1', metric === 'sellIn' && DAY_CLS[ratioLevel(dayRatio, board.settings)])}>{n(v)}</span> : ''}
          </td>
        );
      })}
      <td className="num text-xs">
        {metric === 'sellIn'
          ? n(data.reduce((t, r) => t + r.item.m.sellInMTD, 0))
          : metric === 'delivered'
            ? `${n(data.reduce((t, r) => t + r.item.m.deliveredMTD, 0))} / ${n(data.reduce((t, r) => t + r.item.m.plannedProduction, 0))}`
            : n(data.reduce((t, r) => t + Math.max(0, r.item.m.currentStock), 0))}
      </td>
    </tr>
  );

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented value={mode} onChange={setMode} options={MODES.map((m) => ({ value: m.key, label: m.label }))} />
        <div className="flex items-center gap-1">
          <Button variant="secondary" className="px-2! py-1!" onClick={() => scrollDays(-7)} title="Lùi 7 ngày">
            <ChevronLeft size={15} /> Tuần trước
          </Button>
          <Button variant="secondary" className="px-2! py-1!" onClick={() => scrollToDate(asOf)} title="Cuộn tới ngày đang tính đến">
            <LocateFixed size={15} /> Hôm nay
          </Button>
          <Button variant="secondary" className="px-2! py-1!" onClick={() => scrollDays(7)} title="Tới 7 ngày">
            Tuần sau <ChevronRight size={15} />
          </Button>
          <Button variant="ghost" className="px-2! py-1! text-xs" onClick={() => scroller.current?.scrollTo({ left: scroller.current.scrollWidth, behavior: 'smooth' })} title="Cuộn tới cuối tháng">
            Cuối tháng
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-3 w-5 outline outline-1 outline-dashed outline-violet-400" /> Ngày có lịch SX (số tím = SL hẹn trả)
          </span>
          <span className="text-slate-500">Bán so với chỉ tiêu ngày:</span>
          <span className="rounded bg-emerald-100 px-1 text-emerald-800">Đạt</span>
          <span className="rounded bg-amber-100 px-1 text-amber-900">Gần đạt</span>
          <span className="rounded bg-rose-100 px-1 text-rose-700">Không đạt</span>
          <span className="mx-1 h-4 w-px bg-slate-300" />
          <span className="text-slate-500">Trả hàng:</span>
          <span className="rounded bg-sky-100 px-1 text-sky-800">Trả sớm</span>
          <span className="rounded bg-emerald-100 px-1 text-emerald-800">Đúng hạn</span>
          <span className="rounded bg-amber-100 px-1 text-amber-900">Trả trễ</span>
          <span className="rounded bg-rose-100 px-1 text-rose-700">Quá hạn chưa trả</span>
          <span className="rounded bg-violet-100 px-1 text-violet-800">Ngoài lịch SX</span>
          <span>
            <b>Tồn đậm ●</b> = kiểm thực tế, chữ thường = sổ sách
          </span>
          <span className="rounded bg-slate-200 px-1">Ngày nghỉ</span>
        </div>
      </div>

      <div ref={scroller} className="min-h-[320px] w-full max-w-full flex-1 overflow-auto rounded-lg border border-slate-200">
        <table className="tbl w-max!">
          <thead>
            <tr>
              <th className="sticky left-0 z-30 w-[180px] min-w-[180px] bg-slate-100">Mã hàng</th>
              <th className="num sticky left-[180px] z-30 w-[76px] min-w-[76px] bg-slate-100 px-2!" title="FC nội bộ của tháng">
                FC
              </th>
              <th className="sticky left-[256px] z-30 w-14 min-w-14 border-r border-slate-300 bg-slate-100" />
              {dates.map(dayHead)}
              <th className="num min-w-24">Lũy kế / Hiện tại</th>
            </tr>
          </thead>
          <tbody>
            {metrics.map((m, mi) => totalRow(m, mi))}
            {data.map((r, ri) => {
              // Tô nền xen kẽ theo từng mã để dễ phân biệt nhóm 3 dòng Bán/Tồn/Trả
              const band = ri % 2 === 1 ? 'bg-slate-50' : 'bg-white';
              return (
                <Fragment key={r.item.row.id}>
                  {metrics.map((metric, mi) => (
                    <tr
                      key={metric}
                      className={cn('group cursor-pointer', mi === metrics.length - 1 && '[&>td]:border-b-2 [&>td]:border-b-slate-300')}
                      onClick={() => onOpen(r.item.row.id)}
                    >
                      {mi === 0 && (
                        <td rowSpan={metrics.length} className={cn('sticky left-0 z-10 w-[180px] max-w-[180px] align-top', band)} title={r.item.row.productName}>
                          <div className="flex items-center gap-1">
                            <span className="font-mono text-[13px] font-bold text-slate-900">{r.item.row.productCode}</span>
                            {r.item.row.isKey && <span className="rounded bg-violet-100 px-1 text-[9px] font-bold text-violet-700">KEY</span>}
                          </div>
                          <div className="mt-0.5 line-clamp-2 text-[11px] leading-snug whitespace-normal text-slate-600">{r.item.row.productName}</div>
                          <span className="mt-1 inline-block rounded bg-slate-200/70 px-1.5 text-[10px] font-medium text-slate-600">{r.item.row.customer}</span>
                        </td>
                      )}
                      {mi === 0 && (
                        <td rowSpan={metrics.length} className={cn('num sticky left-[180px] z-10 w-[76px] min-w-[76px] px-2! align-top', band)}>
                          <div className="text-[15px] font-bold text-brand-700">{n(r.item.row.fcInternal)}</div>
                          <div className="text-[10px] text-slate-500" title="Chỉ tiêu ngày = FC ÷ số ngày làm việc">
                            {n(r.item.m.dayTarget)}/ngày
                          </div>
                        </td>
                      )}
                      <td className={cn('sticky left-[256px] z-10 w-14 min-w-14 border-r border-slate-300 py-1! text-center', band)}>{metricPill(metric)}</td>
                      {r.days.map((d) => renderCell(r, d, metric))}
                      <td className={cn('num text-xs font-semibold text-slate-700', band)}>{rowTotal(r, metric)}</td>
                    </tr>
                  ))}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
