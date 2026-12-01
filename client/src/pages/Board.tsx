import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ALERT_LABEL, sumTotals, trackDeliveries, type DeliveryTrack } from '../../../shared/calc';
import { BoardTimeline } from '../components/BoardTimeline';
import { Filters, useFilters } from '../components/Filters';
import { RowDetail } from '../components/RowDetail';
import { Card, Empty, ErrorBox, LevelBadge, ProgressBar } from '../components/ui';
import { useAppState, useBoard, type ComputedRow } from '../lib/app-state';
import { dm, money, n, pct } from '../lib/format';

type SortKey = 'default' | 'projectedPct' | 'pct' | 'fcValue' | 'level';

const LEVEL_ORDER = { red: 0, yellow: 1, gray: 2, green: 3 };

export function BoardPage() {
  const { monthId, asOf } = useAppState();
  const { data, computed, isLoading, error } = useBoard();
  const [view, setView] = useState<'summary' | 'timeline'>('summary');
  const { f, setF, customers, filtered } = useFilters(computed);
  const [sort, setSort] = useState<SortKey>('default');
  const [detail, setDetail] = useState<number | null>(null);

  const rows = useMemo(() => {
    const list = [...filtered];
    const v = (x: number | null) => (x == null ? Infinity : x);
    if (sort === 'projectedPct') list.sort((a, b) => v(a.m.projectedPct) - v(b.m.projectedPct));
    if (sort === 'pct') list.sort((a, b) => v(a.m.pct) - v(b.m.pct));
    if (sort === 'fcValue') list.sort((a, b) => b.m.fcInternalValue - a.m.fcInternalValue);
    if (sort === 'level') list.sort((a, b) => LEVEL_ORDER[a.m.level] - LEVEL_ORDER[b.m.level]);
    return list;
  }, [filtered, sort]);
  const totals = useMemo(() => sumTotals(filtered), [filtered]);
  const tracks = useMemo(() => {
    const m = new Map<number, DeliveryTrack>();
    if (data) for (const c of computed) m.set(c.row.id, trackDeliveries(c.row, data.entries, asOf));
    return m;
  }, [computed, data, asOf]);

  if (!monthId) return <Empty>Chưa có dữ liệu. <Link to="/import" className="text-sky-700 underline">Import đầu tháng</Link></Empty>;
  if (isLoading) return <div className="text-sm text-slate-500">Đang tải…</div>;
  if (error) return <ErrorBox error={error} />;

  const th = (label: string, key: SortKey, cls = 'num') => (
    <th className={`${cls} cursor-pointer select-none hover:text-sky-700`} onClick={() => setSort(sort === key ? 'default' : key)}>
      {label}
      {sort === key ? ' ▲' : ''}
    </th>
  );
  const detailRow = computed.find((c) => c.row.id === detail);

  return (
    <Card
      title={
        <div className="inline-flex overflow-hidden rounded-md border border-slate-300 text-sm font-normal">
          {(['summary', 'timeline'] as const).map((v) => (
            <button
              key={v}
              onClick={() => setView(v)}
              className={v === view ? 'bg-sky-700 px-3 py-1 text-white' : 'bg-white px-3 py-1 text-slate-600 hover:bg-slate-50'}
            >
              {v === 'summary' ? 'Tổng hợp' : 'Theo ngày'}
            </button>
          ))}
        </div>
      }
      actions={<Filters f={f} setF={setF} customers={customers} count={rows.length} />}
      className="flex h-full flex-col"
    >
      {view === 'timeline' && data ? (
        <BoardTimeline rows={rows} board={data} asOf={asOf} onOpen={setDetail} />
      ) : (
      <div className="max-h-[calc(100vh-190px)] overflow-auto">
        <table className="tbl w-full">
          <thead>
            <tr>
              <th className="sticky left-0 z-20 bg-slate-100">Mã hàng</th>
              <th>Tên hàng</th>
              <th>Khách</th>
              <th className="num" title="Cố định từ file import">Tồn đầu</th>
              <th className="num">FC KH</th>
              {th('FC nội bộ', 'fcValue')}
              <th className="num">Lịch SX</th>
              <th className="num">Trả TT</th>
              <th>Tiến độ trả hàng</th>
              <th className="num">Sell-in</th>
              {th('% đạt', 'pct', '')}
              {th('Dự báo', 'projectedPct')}
              <th className="num">Tồn hiện tại</th>
              <th className="num">Lệch kho</th>
              <th className="num" title="Số ngày làm việc tồn kho đủ bán">Đủ bán</th>
              {th('Trạng thái', 'level', '')}
              <th>Cảnh báo</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <BoardRow key={c.row.id} c={c} track={tracks.get(c.row.id)} onOpen={() => setDetail(c.row.id)} />
            ))}
          </tbody>
          <tfoot>
            <tr className="sticky bottom-0 bg-slate-100 font-semibold">
              <td className="sticky left-0 bg-slate-100 px-2 py-2 text-sm">Tổng</td>
              <td colSpan={4} />
              <td className="num px-2 text-sm">{n(totals.fcInternal)}</td>
              <td />
              <td className="num px-2 text-sm">{n(totals.delivered)}</td>
              <td />
              <td className="num px-2 text-sm">{n(totals.sellIn)}</td>
              <td className="px-2 text-sm">{pct(totals.pct)}</td>
              <td className="num px-2 text-sm">{pct(totals.projectedPct)}</td>
              <td colSpan={5} className="px-2 text-xs font-normal text-slate-600">
                Giá trị: {money(totals.sellInValue)} / {money(totals.fcInternalValue)} ({pct(totals.pctValue)})
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
      )}
      {detailRow && <RowDetail item={detailRow} onClose={() => setDetail(null)} />}
    </Card>
  );
}

function BoardRow({ c, track, onOpen }: { c: ComputedRow; track?: DeliveryTrack; onOpen: () => void }) {
  const { row, m } = c;
  const nextBatch = row.batches.find((b) => b.date);
  return (
    <tr className="cursor-pointer" onClick={onOpen}>
      <td className="sticky left-0 bg-white font-mono text-xs">
        {row.productCode}
        {row.isKey && <span className="ml-1 rounded bg-violet-100 px-1 text-[10px] text-violet-700">KEY</span>}
      </td>
      <td className="max-w-80 truncate" title={row.productName}>{row.productName}</td>
      <td className="text-xs">{row.customer}</td>
      <td className="num">{n(row.openingStock)}</td>
      <td className="num">{n(row.fcCustomer)}</td>
      <td className="num font-medium">{n(row.fcInternal)}</td>
      <td className="num" title={row.batches.map((b) => `${n(b.qty)} – ${b.date ? dm(b.date) : 'chưa rõ ngày'}`).join('\n')}>
        {m.plannedProduction ? (
          <>
            {n(m.plannedProduction)}
            <div className="text-[10px] text-slate-400">{nextBatch ? dm(nextBatch.date) : 'chưa rõ ngày'}{row.batches.length > 1 ? ` +${row.batches.length - 1}` : ''}</div>
          </>
        ) : (
          '–'
        )}
      </td>
      <td className={`num ${m.factoryLateQty > 0 ? 'text-amber-700' : ''}`}>{n(m.deliveredMTD)}</td>
      <td>
        <DeliveryBadges track={track} />
      </td>
      <td className="num">{n(m.sellInMTD)}</td>
      <td>
        <div className="flex items-center gap-2">
          <ProgressBar value={m.pct} marker={m.timePct} />
          <span className="w-10 text-xs tabular-nums">{pct(m.pct)}</span>
        </div>
      </td>
      <td className="num">
        {n(m.projected)}
        <div className="text-[10px] text-slate-500">{pct(m.projectedPct)}</div>
      </td>
      <td className={`num ${m.currentStock <= 0 ? 'text-rose-600' : ''}`}>{n(m.currentStock)}</td>
      <td className={`num ${m.lastCount && m.lastCount.diff !== 0 ? 'text-amber-700' : 'text-slate-400'}`}>{m.lastCount ? n(m.lastCount.diff) : '–'}</td>
      <td className="num">{m.daysOfCover != null ? m.daysOfCover.toFixed(1) : '–'}</td>
      <td>
        <LevelBadge level={m.level} />
      </td>
      <td className="max-w-64 truncate text-xs text-slate-600" title={m.alerts.map((a) => `${ALERT_LABEL[a.type]}: ${a.message}`).join('\n')}>
        {m.alerts.map((a) => ALERT_LABEL[a.type]).join(' · ')}
      </td>
    </tr>
  );
}

function DeliveryBadges({ track }: { track?: DeliveryTrack }) {
  if (!track || !track.summary.batches) return <span className="text-xs text-slate-400">Không có lịch</span>;
  const s = track.summary;
  const chip = (text: string, cls: string) => <span className={`rounded px-1.5 py-0.5 text-[11px] ${cls}`}>{text}</span>;
  return (
    <div
      className="flex flex-wrap gap-1"
      title={track.batches
        .map((b) => `${b.date ? b.date.split('-').reverse().slice(0, 2).join('/') : '?'}: ${b.delivered.toLocaleString('vi-VN')}/${b.qty.toLocaleString('vi-VN')}${b.daysDiff ? ` (${b.daysDiff > 0 ? 'trễ' : 'sớm'} ${Math.abs(b.daysDiff)} ngày)` : ''}`)
        .join('\n')}
    >
      {chip(`${s.done}/${s.batches} đợt`, 'bg-slate-100 text-slate-700')}
      {s.early > 0 && chip(`${s.early} sớm`, 'bg-sky-100 text-sky-800')}
      {s.late > 0 && chip(`${s.late} trễ`, 'bg-amber-100 text-amber-900')}
      {s.overdue > 0 && chip(`${s.overdue} quá hạn`, 'bg-rose-100 text-rose-700')}
    </div>
  );
}
