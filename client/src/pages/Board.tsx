import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ALERT_LABEL, sumTotals, trackDeliveries, type DeliveryTrack } from '../../../shared/calc';
import { BoardTimeline } from '../components/BoardTimeline';
import { Filters, useFilters } from '../components/Filters';
import { RowDetail } from '../components/RowDetail';
import { Card, CustomerTag, Empty, ErrorBox, LevelBadge, PageHeader, ProductCell, ProgressBar, Segmented } from '../components/ui';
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
  const showFcKH = useMemo(() => computed.some((c) => c.row.fcCustomer > 0), [computed]);

  if (!monthId)
    return (
      <Empty>
        Chưa có dữ liệu.{' '}
        <Link to="/import" className="font-medium text-brand-600 underline">
          Import đầu tháng
        </Link>
      </Empty>
    );
  if (isLoading) return <div className="text-sm text-slate-500">Đang tải…</div>;
  if (error) return <ErrorBox error={error} />;

  const th = (label: string, key: SortKey, cls = 'num') => (
    <th className={`${cls} cursor-pointer select-none hover:text-brand-700`} onClick={() => setSort(sort === key ? 'default' : key)} title="Bấm để sắp xếp">
      {label}
      {sort === key ? ' ↑' : ''}
    </th>
  );
  const detailRow = computed.find((c) => c.row.id === detail);

  return (
    <div className="flex min-h-full flex-col">
      <PageHeader
        title="Bảng quản lý"
        description={
          view === 'summary'
            ? 'Tổng hợp kế hoạch, thực hiện và tồn kho của từng mã. Bấm vào dòng để xem chi tiết.'
            : 'Diễn biến từng ngày: bán bao nhiêu, tồn bao nhiêu, nhà máy trả hàng sớm/đúng/trễ so với lịch.'
        }
        actions={
          <Segmented
            value={view}
            onChange={setView}
            options={[
              { value: 'summary', label: 'Tổng hợp' },
              { value: 'timeline', label: 'Theo ngày' },
            ]}
          />
        }
      />

      <Card className="flex flex-1 flex-col" bodyClassName="flex flex-1 flex-col p-0">
        <div className="border-b border-slate-100 px-3 py-2">
          <Filters f={f} setF={setF} customers={customers} count={rows.length} />
        </div>

        {view === 'timeline' && data ? (
          <div className="flex-1 p-3">
            <BoardTimeline rows={rows} board={data} asOf={asOf} onOpen={setDetail} />
          </div>
        ) : (
          <div className="min-h-[420px] flex-1 overflow-auto" style={{ maxHeight: 'calc(100vh - 170px)' }}>
            <table className="tbl">
              <thead>
                <tr>
                  <th className="sticky left-0 z-20 min-w-56">Sản phẩm</th>
                  <th>Khách</th>
                  {th('FC nội bộ', 'fcValue')}
                  {showFcKH && <th className="num">FC KH</th>}
                  <th className="num" title="Đã trả / lịch SX trong tháng">
                    Trả hàng / Lịch SX
                  </th>
                  <th>Tiến độ trả</th>
                  {th('Sell-in · % đạt', 'pct')}
                  {th('Dự báo', 'projectedPct')}
                  <th className="num" title="Tồn hiện tại · số ngày đủ bán">
                    Tồn kho
                  </th>
                  {th('Trạng thái', 'level', '')}
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <BoardRow key={c.row.id} c={c} track={tracks.get(c.row.id)} showFcKH={showFcKH} onOpen={() => setDetail(c.row.id)} />
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td className="sticky left-0 z-20 bg-slate-50">
                    Tổng <span className="font-normal text-slate-500">({rows.length} mã)</span>
                  </td>
                  <td />
                  <td className="num">
                    {n(totals.fcInternal)}
                    <div className="text-[11px] font-normal text-slate-500">{money(totals.fcInternalValue)}</div>
                  </td>
                  {showFcKH && <td className="num">{n(totals.fcCustomer)}</td>}
                  <td className="num">{n(totals.delivered)}</td>
                  <td />
                  <td className="num">
                    {n(totals.sellIn)} · {pct(totals.pct)}
                    <div className="text-[11px] font-normal text-slate-500">{money(totals.sellInValue)}</div>
                  </td>
                  <td className="num">{pct(totals.projectedPct)}</td>
                  <td />
                  <td className="text-xs font-normal">
                    <span className="text-rose-600">{totals.red} đỏ</span> · <span className="text-amber-600">{totals.yellow} vàng</span>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Card>
      {detailRow && <RowDetail item={detailRow} onClose={() => setDetail(null)} />}
    </div>
  );
}

function BoardRow({ c, track, showFcKH, onOpen }: { c: ComputedRow; track?: DeliveryTrack; showFcKH: boolean; onOpen: () => void }) {
  const { row, m } = c;
  const nextBatch = row.batches.find((b) => b.date && b.date >= new Date().toISOString().slice(0, 10)) ?? row.batches.find((b) => b.date);
  return (
    <tr className="group cursor-pointer" onClick={onOpen}>
      <td className="sticky left-0 z-10 max-w-60 bg-white group-hover:bg-brand-50">
        <ProductCell code={row.productCode} name={row.productName} isKey={row.isKey} />
      </td>
      <td>
        <CustomerTag name={row.customer} />
      </td>
      <td className="num font-medium">{n(row.fcInternal)}</td>
      {showFcKH && <td className="num text-slate-500">{n(row.fcCustomer)}</td>}
      <td className="num">
        <span className={m.factoryLateQty > 0 ? 'font-medium text-amber-700' : ''}>{n(m.deliveredMTD)}</span>
        <span className="text-slate-400"> / {m.plannedProduction ? n(m.plannedProduction) : '–'}</span>
        {nextBatch && <div className="text-[11px] text-slate-400">hẹn {dm(nextBatch.date)}{row.batches.length > 1 ? ` (+${row.batches.length - 1} đợt)` : ''}</div>}
      </td>
      <td>
        <DeliveryBadges track={track} />
      </td>
      <td className="num">
        <div className="flex items-center justify-end gap-2">
          <span className="tabular-nums">{n(m.sellInMTD)}</span>
          <ProgressBar value={m.pct} marker={m.timePct} className="w-12" />
          <span className="w-10 text-xs font-medium tabular-nums">{pct(m.pct)}</span>
        </div>
        {m.cumPct != null && (
          <div className={`text-[11px] ${m.cumLevel === 'red' ? 'text-rose-600' : m.cumLevel === 'yellow' ? 'text-amber-600' : 'text-emerald-600'}`}>
            tiến độ lũy kế {Math.round(m.cumPct * 100)}%
          </div>
        )}
      </td>
      <td className="num">
        <span className="font-medium">{pct(m.projectedPct)}</span>
        <div className="text-[11px] text-slate-400">≈ {n(m.projected)}</div>
      </td>
      <td className={`num ${m.stockBase.source !== 'none' && m.currentStock <= 0 ? 'text-rose-600' : ''}`}>
        {m.stockBase.source === 'none' ? <span className="text-xs text-slate-400">chưa nhập</span> : n(m.currentStock)}
        {m.daysOfCover != null && <div className="text-[11px] text-slate-400">đủ {m.daysOfCover.toFixed(1)} ngày</div>}
        {m.lastCount && m.lastCount.diff !== 0 && <div className="text-[11px] text-amber-600">lệch {n(m.lastCount.diff)}</div>}
      </td>
      <td title={m.alerts.map((a) => `${ALERT_LABEL[a.type]}: ${a.message}`).join('\n')}>
        <LevelBadge level={m.level} />
        {m.alerts.length > 0 && <div className="mt-0.5 max-w-36 truncate text-[11px] text-slate-500">{m.alerts.map((a) => ALERT_LABEL[a.type]).join(' · ')}</div>}
      </td>
    </tr>
  );
}

function DeliveryBadges({ track }: { track?: DeliveryTrack }) {
  if (!track || !track.summary.batches) return <span className="text-xs text-slate-400">Không có lịch</span>;
  const s = track.summary;
  const chip = (text: string, cls: string) => <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-medium ${cls}`}>{text}</span>;
  return (
    <div
      className="flex flex-wrap gap-1"
      title={track.batches
        .map((b) => `${b.date ? b.date.split('-').reverse().slice(0, 2).join('/') : '?'}: ${b.delivered.toLocaleString('vi-VN')}/${b.qty.toLocaleString('vi-VN')}${b.daysDiff ? ` (${b.daysDiff > 0 ? 'trễ' : 'sớm'} ${Math.abs(b.daysDiff)} ngày)` : ''}`)
        .join('\n')}
    >
      {chip(`${s.done}/${s.batches} đợt`, 'bg-slate-100 text-slate-600')}
      {s.early > 0 && chip(`${s.early} sớm`, 'bg-sky-100 text-sky-800')}
      {s.onTime > 0 && chip(`${s.onTime} đúng hạn`, 'bg-emerald-100 text-emerald-800')}
      {s.late > 0 && chip(`${s.late} trễ`, 'bg-amber-100 text-amber-900')}
      {s.overdue > 0 && chip(`${s.overdue} quá hạn`, 'bg-rose-100 text-rose-700')}
    </div>
  );
}
