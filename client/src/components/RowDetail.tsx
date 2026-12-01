import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2, X } from 'lucide-react';
import { ALERT_LABEL, BATCH_STATUS_LABEL, trackDeliveries, type BatchStatus } from '../../../shared/calc';
import type { BatchDTO } from '../../../shared/types';
import { api } from '../lib/api';
import { useAppState, useBoard, type ComputedRow } from '../lib/app-state';
import { dm, dmy, money, n, parseNum, pct } from '../lib/format';
import { Button, DateInput, ErrorBox, Input, LevelBadge } from './ui';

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

  const entries = useMemo(
    () => (data?.entries ?? []).filter((e) => e.planRowId === row.id).sort((a, b) => a.date.localeCompare(b.date)),
    [data, row.id],
  );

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

  const track = useMemo(() => trackDeliveries(row, data?.entries ?? [], asOf), [row, data, asOf]);
  const stCls: Record<BatchStatus, string> = {
    early: 'bg-sky-100 text-sky-800',
    on_time: 'bg-emerald-100 text-emerald-800',
    late: 'bg-amber-100 text-amber-900',
    partial: 'bg-slate-100 text-slate-700',
    overdue: 'bg-rose-100 text-rose-700',
    pending: 'bg-slate-100 text-slate-500',
    no_date: 'bg-slate-100 text-slate-500',
  };

  let cumSell = 0;
  let cumDel = 0;

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-slate-900/30" onClick={onClose}>
      <div className="h-full w-full max-w-3xl overflow-auto bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3">
          <div>
            <div className="text-xs text-slate-500">
              {row.customer} · <span className="font-mono">{row.productCode}</span> {row.isKey && <span className="ml-1 rounded bg-violet-100 px-1.5 text-violet-700">Key</span>}
            </div>
            <div className="font-semibold">{row.productName}</div>
          </div>
          <button onClick={onClose} className="rounded p-1 text-slate-500 hover:bg-slate-100">
            <X size={18} />
          </button>
        </div>

        <div className="space-y-5 p-5">
          <div className="grid grid-cols-3 gap-3 text-sm">
            <Info
              label="Tồn đầu kỳ"
              value={row.openingStock != null ? n(row.openingStock) : m.stockBase.source === 'count' ? `Mốc kiểm kho ${dm(m.stockBase.date)}: ${n(m.stockBase.qty)}` : 'Chưa có – nhập Tồn kho TT'}
            />
            <Info label="FC nội bộ" value={`${n(row.fcInternal)} (${money(m.fcInternalValue)})`} />
            <Info label="FC khách hàng" value={n(row.fcCustomer)} />
            <Info label="Sell-in lũy kế" value={`${n(m.sellInMTD)} · ${pct(m.pct)}`} />
            <Info label="Dự báo cuối tháng" value={`${n(m.projected)} · ${pct(m.projectedPct)}`} />
            <Info label="Trạng thái" value={<LevelBadge level={m.level} />} />
            <Info label="Trả thực tế lũy kế" value={`${n(m.deliveredMTD)} / ${n(m.plannedProduction)} lịch SX`} />
            <Info label="Tồn hiện tại" value={`${n(m.currentStock)} (sổ sách ${n(m.bookStock)})`} />
            <Info label="Ngày đủ hàng" value={m.daysOfCover != null ? `${m.daysOfCover.toFixed(1)} ngày` : '–'} />
            {row.factoryReturnQty != null && (
              <Info label="Lịch trả NM (file 1)" value={`${n(row.factoryReturnQty)} · ${dmy(row.factoryReturnDate)}`} />
            )}
          </div>

          {m.alerts.length > 0 && (
            <div className="space-y-1.5">
              {m.alerts.map((a, i) => (
                <div key={i} className={`rounded-md px-3 py-2 text-sm ${a.level === 'red' ? 'bg-rose-50 text-rose-800' : 'bg-amber-50 text-amber-900'}`}>
                  <b>{ALERT_LABEL[a.type]}:</b> {a.message}
                </div>
              ))}
            </div>
          )}

          <div>
            <h3 className="mb-2 text-sm font-semibold">Tiến độ trả hàng so với lịch SX</h3>
            <table className="tbl w-full">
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
                    <td>{b.date ? dm(b.date) : '–'}</td>
                    <td className="num">{n(b.qty)}</td>
                    <td className="num">{n(b.delivered)}</td>
                    <td className="text-xs">{b.pieces.map((p) => `${dm(p.date)}: ${n(p.qty)}`).join(' · ') || '–'}</td>
                    <td>
                      <span className={`rounded px-1.5 py-0.5 text-xs ${stCls[b.status]}`}>
                        {BATCH_STATUS_LABEL[b.status]}
                        {b.daysDiff ? ` ${Math.abs(b.daysDiff)} ngày` : ''}
                      </span>
                    </td>
                  </tr>
                ))}
                {!track.batches.length && (
                  <tr>
                    <td colSpan={5} className="text-slate-400">Chưa có lịch SX</td>
                  </tr>
                )}
                {track.extra.length > 0 && (
                  <tr>
                    <td colSpan={5} className="text-xs text-amber-800">
                      Trả ngoài lịch: {track.extra.map((p) => `${dm(p.date)}: ${n(p.qty)}`).join(' · ')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-sm font-semibold">Lịch sản xuất (các đợt)</h3>
              <Button variant="secondary" onClick={() => setBatches([...batches, { qty: '', date: '', note: '' }])}>
                <Plus size={14} /> Thêm đợt
              </Button>
            </div>
            <table className="tbl w-full">
              <thead>
                <tr>
                  <th>Số lượng</th>
                  <th>Ngày</th>
                  <th>Ghi chú</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {batches.map((b, i) => (
                  <tr key={i}>
                    <td>
                      <Input value={b.qty} onChange={(e) => setBatches(batches.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)))} className="w-28 text-right" />
                    </td>
                    <td>
                      <DateInput allowEmpty value={b.date} onCommit={(v) => setBatches(batches.map((x, j) => (j === i ? { ...x, date: v } : x)))} />
                    </td>
                    <td>
                      <Input value={b.note} onChange={(e) => setBatches(batches.map((x, j) => (j === i ? { ...x, note: e.target.value } : x)))} className="w-64" />
                    </td>
                    <td>
                      <button className="text-slate-400 hover:text-rose-600" onClick={() => setBatches(batches.filter((_, j) => j !== i))}>
                        <Trash2 size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
                {!batches.length && (
                  <tr>
                    <td colSpan={4} className="text-slate-400">Chưa có lịch SX</td>
                  </tr>
                )}
              </tbody>
            </table>
            <label className="mt-3 block text-sm">
              <span className="text-slate-600">Ghi chú</span>
              <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm" />
            </label>
            <div className="mt-2 flex items-center gap-3">
              <Button onClick={() => save.mutate()} disabled={save.isPending}>
                {save.isPending ? 'Đang lưu…' : 'Lưu lịch SX & ghi chú'}
              </Button>
              {save.isSuccess && <span className="text-sm text-emerald-600">Đã lưu</span>}
              <ErrorBox error={save.error} />
            </div>
          </div>

          <div>
            <h3 className="mb-2 text-sm font-semibold">Số liệu đã nhập trong tháng</h3>
            <table className="tbl w-full">
              <thead>
                <tr>
                  <th>Ngày</th>
                  <th className="num">Trả thực tế</th>
                  <th className="num">Lũy kế trả</th>
                  <th className="num">Sell-in</th>
                  <th className="num">Lũy kế sell-in</th>
                  <th className="num">Tồn MB</th>
                  <th className="num">Tồn MN</th>
                  <th className="num">Tổng tồn</th>
                  <th>Ghi chú</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((e) => {
                  cumSell += e.sellIn ?? 0;
                  cumDel += e.delivered ?? 0;
                  return (
                    <tr key={e.date} className={e.date > asOf ? 'text-slate-400' : ''}>
                      <td>{dm(e.date)}</td>
                      <td className="num">{n(e.delivered)}</td>
                      <td className="num text-slate-500">{n(cumDel)}</td>
                      <td className="num">{n(e.sellIn)}</td>
                      <td className="num text-slate-500">{n(cumSell)}</td>
                      <td className="num">{n(e.stockNorth)}</td>
                      <td className="num">{n(e.stockSouth)}</td>
                      <td className="num font-medium">{n(e.stockActual)}</td>
                      <td className="text-xs">{e.note}</td>
                    </tr>
                  );
                })}
                {!entries.length && (
                  <tr>
                    <td colSpan={9} className="text-slate-400">Chưa nhập số liệu</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

function Info({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="rounded-md bg-slate-50 px-3 py-2">
      <div className="text-xs text-slate-500">{label}</div>
      <div className="font-medium tabular-nums">{value}</div>
    </div>
  );
}
