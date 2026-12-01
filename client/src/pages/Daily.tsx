import { useEffect, useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, FileSpreadsheet, Save, X } from 'lucide-react';
import { clampAsOf, computeRow, monthDays, ratioLevel, sumTotals } from '../../../shared/calc';
import type { EntryDTO, MonthBoardDTO } from '../../../shared/types';
import { Filters, useFilters } from '../components/Filters';
import { Button, Card, CustomerTag, Empty, ErrorBox, Input, LevelBadge, PageHeader, ProductCell, RatioPill } from '../components/ui';
import { api, type SellInImport, type StockImport } from '../lib/api';
import { useAppState, useBoard, type ComputedRow } from '../lib/app-state';
import { cn, dm, dmy, n, parseNum, pct } from '../lib/format';

/** Thứ tự cột nhập: Sell-in | Tồn MB | Tồn MN | (Tổng tồn – tự tính) | Trả hàng TT | Ghi chú */
const FIELDS = ['sellIn', 'stockNorth', 'stockSouth', 'delivered', 'note'] as const;
type Field = (typeof FIELDS)[number];
type NumField = Exclude<Field, 'note'>;
type Draft = Partial<Record<Field, string>>;

const WEEKDAY = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

/** Tổng tồn của 1 dòng: ưu tiên MB + MN, nếu không có thì lấy tồn tổng đã lưu */
function stockTotal(north: number | null, south: number | null, fallback: number | null) {
  if (north == null && south == null) return fallback;
  return (north ?? 0) + (south ?? 0);
}

/** Tính nháp sell-in cho 1 ngày từ file đã import: chỉ những ô khác với số đã lưu */
function sellInDrafts(board: MonthBoardDTO, imp: SellInImport, date: string): Record<number, string> {
  const fromFile = imp.byDate[date] ?? {};
  const out: Record<number, string> = {};
  for (const row of board.rows) {
    const saved = board.entries.find((e) => e.planRowId === row.id && e.date === date)?.sellIn ?? null;
    const q = fromFile[row.id] ?? 0;
    if (q > 0 && q !== saved) out[row.id] = n(q);
    else if (q === 0 && saved != null && saved !== 0) out[row.id] = '0';
  }
  return out;
}

export function DailyPage() {
  const { monthId, asOf } = useAppState();
  const { data, isLoading, error } = useBoard();
  const qc = useQueryClient();
  const [date, setDate] = useState(asOf);
  const [drafts, setDrafts] = useState<Record<number, Draft>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const [sellImp, setSellImp] = useState<(SellInImport & { fileName: string }) | null>(null);
  const [stockImp, setStockImp] = useState<(StockImport & { fileName: string; date: string }) | null>(null);
  const [includePending, setIncludePending] = useState(false);
  const sellRef = useRef<HTMLInputElement>(null);
  const stockRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (monthId) setDate((d) => (d.startsWith(monthId) ? d : clampAsOf(monthId, asOf)));
  }, [monthId, asOf]);

  const entryMap = useMemo(() => {
    const m = new Map<number, EntryDTO>();
    for (const e of data?.entries ?? []) if (e.date === date) m.set(e.planRowId, e);
    return m;
  }, [data, date]);

  /** Giá trị số của 1 ô: nháp nếu có, không thì số đã lưu */
  const numOf = (rowId: number, field: NumField): number | null => {
    const d = drafts[rowId]?.[field];
    if (d !== undefined) return parseNum(d);
    return (entryMap.get(rowId)?.[field] as number | null | undefined) ?? null;
  };
  const totalOf = (rowId: number) => stockTotal(numOf(rowId, 'stockNorth'), numOf(rowId, 'stockSouth'), entryMap.get(rowId)?.stockActual ?? null);

  // Chỉ số tính đến ngày đang nhập (bao gồm số chưa lưu để thấy ngay kết quả)
  const computed = useMemo<ComputedRow[]>(() => {
    if (!data) return [];
    const others = data.entries.filter((e) => !(e.date === date && drafts[e.planRowId]));
    const draftEntries: EntryDTO[] = Object.keys(drafts).map((id) => {
      const rowId = Number(id);
      return {
        planRowId: rowId,
        date,
        delivered: numOf(rowId, 'delivered'),
        sellIn: numOf(rowId, 'sellIn'),
        stockActual: totalOf(rowId),
      };
    });
    const entries = [...others, ...draftEntries];
    return data.rows.map((row) => ({ row, m: computeRow(row, entries, date, data.settings) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, drafts, date, entryMap]);

  const { f, setF, customers, filtered } = useFilters(computed);
  const tot = useMemo(() => sumTotals(filtered), [filtered]);
  const dirtyCount = Object.keys(drafts).length;

  const save = useMutation({
    mutationFn: () => {
      const list: Partial<EntryDTO>[] = Object.entries(drafts).map(([id, d]) => {
        const e: Partial<EntryDTO> = { planRowId: Number(id), date };
        if (d.delivered !== undefined) e.delivered = parseNum(d.delivered);
        if (d.sellIn !== undefined) e.sellIn = parseNum(d.sellIn);
        if (d.stockNorth !== undefined || d.stockSouth !== undefined) {
          e.stockNorth = numOf(Number(id), 'stockNorth');
          e.stockSouth = numOf(Number(id), 'stockSouth');
        }
        if (d.note !== undefined) e.note = d.note.trim() || null;
        return e;
      });
      return api.saveEntries(list);
    },
    onSuccess: async (r) => {
      setDrafts({});
      setMsg(`Đã lưu ${r.saved} dòng${r.removed ? `, xóa ${r.removed} dòng trống` : ''}`);
      await qc.invalidateQueries({ queryKey: ['board'] });
    },
  });

  // ---------- Import sell-in ----------
  const applySellIn = (imp: SellInImport, d: string, board: MonthBoardDTO) => {
    const vals = sellInDrafts(board, imp, d);
    setDrafts((prev) => {
      const next = { ...prev };
      for (const [id, v] of Object.entries(vals)) next[Number(id)] = { ...next[Number(id)], sellIn: v };
      return next;
    });
    return Object.keys(vals).length;
  };

  const sellM = useMutation({
    mutationFn: (file: File) => {
      const fd = new FormData();
      fd.append('monthId', monthId!);
      fd.append('file', file);
      fd.append('includePending', String(includePending));
      return api.importSellIn(fd).then((r) => ({ ...r, fileName: file.name }));
    },
    onSuccess: (r) => {
      setSellImp(r);
      const changed = data ? applySellIn(r, date, data) : 0;
      setMsg(`Sell-in: đã điền ${changed} ô cho ngày ${dm(date)}`);
    },
  });

  const saveAllSellIn = useMutation({
    mutationFn: () => {
      const list: Partial<EntryDTO>[] = [];
      for (const d of monthDays(monthId!)) {
        for (const [id, v] of Object.entries(sellInDrafts(data!, sellImp!, d))) {
          list.push({ planRowId: Number(id), date: d, sellIn: parseNum(v) });
        }
      }
      return api.saveEntries(list);
    },
    onSuccess: async (r) => {
      setDrafts((prev) => {
        const next: Record<number, Draft> = {};
        for (const [id, d] of Object.entries(prev)) {
          const { sellIn: _drop, ...rest } = d;
          if (Object.keys(rest).length) next[Number(id)] = rest;
        }
        return next;
      });
      setMsg(`Đã lưu sell-in cả tháng: ${r.saved} ô`);
      await qc.invalidateQueries({ queryKey: ['board'] });
    },
  });

  // ---------- Import tồn kho ----------
  const stockM = useMutation({
    mutationFn: (file: File) => {
      const fd = new FormData();
      fd.append('monthId', monthId!);
      fd.append('file', file);
      return api.importStock(fd).then((r) => ({ ...r, fileName: file.name, date }));
    },
    onSuccess: (r) => {
      setStockImp(r);
      setDrafts((prev) => {
        const next = { ...prev };
        for (const s of r.rows) next[s.planRowId] = { ...next[s.planRowId], stockNorth: n(s.north), stockSouth: n(s.south) };
        return next;
      });
      setMsg(`Tồn kho: đã điền ${r.rows.length} mã cho ngày ${dm(date)}`);
    },
  });

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (dirtyCount && !save.isPending) save.mutate();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dirtyCount, save]);

  useEffect(() => {
    if (!dirtyCount) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirtyCount]);

  if (!monthId) return <Empty>Chưa có dữ liệu. <Link to="/import" className="text-sky-700 underline">Import đầu tháng</Link></Empty>;
  if (isLoading) return <div className="text-sm text-slate-500">Đang tải…</div>;
  if (error) return <ErrorBox error={error} />;

  const days = monthDays(monthId);
  const changeDate = (d: string) => {
    if (d === date) return;
    if (dirtyCount && !confirm(`Có ${dirtyCount} dòng chưa lưu. Bỏ thay đổi và chuyển ngày?`)) return;
    setDrafts({});
    setMsg(null);
    setDate(d);
    // File sell-in đã import có số của nhiều ngày: tự điền cho ngày mới chọn
    if (sellImp && data) {
      const changed = applySellIn(sellImp, d, data);
      if (changed) setMsg(`Sell-in: đã điền ${changed} ô cho ngày ${dm(d)} từ file ${sellImp.fileName}`);
    }
  };
  const idx = days.indexOf(date);

  const value = (rowId: number, field: Field) => {
    const d = drafts[rowId]?.[field];
    if (d !== undefined) return d;
    const v = entryMap.get(rowId)?.[field];
    if (v == null) return '';
    return field === 'note' ? String(v) : n(v as number);
  };

  const setValue = (rowId: number, field: Field, v: string) => {
    setMsg(null);
    setDrafts((prev) => ({ ...prev, [rowId]: { ...prev[rowId], [field]: v } }));
  };

  const focusCell = (r: number, fi: number) => {
    const el = document.querySelector<HTMLInputElement>(`input[data-r="${r}"][data-f="${fi}"]`);
    el?.focus();
    el?.select();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>, r: number, fi: number) => {
    if (e.key === 'Enter' || e.key === 'ArrowDown') {
      e.preventDefault();
      focusCell(r + 1, fi);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      focusCell(r - 1, fi);
    } else if (e.key === 'ArrowRight' && e.currentTarget.selectionStart === e.currentTarget.value.length) {
      focusCell(r, fi + 1);
    } else if (e.key === 'ArrowLeft' && e.currentTarget.selectionStart === 0) {
      focusCell(r, fi - 1);
    }
  };

  // Dán nhiều ô từ Excel: điền xuống dưới và sang phải bắt đầu từ ô đang chọn
  const onPaste = (e: ClipboardEvent<HTMLInputElement>, r: number, fi: number) => {
    const text = e.clipboardData.getData('text/plain');
    if (!text.includes('\n') && !text.includes('\t')) return;
    e.preventDefault();
    const lines = text.replace(/\r/g, '').replace(/\n$/, '').split('\n');
    setDrafts((prev) => {
      const next = { ...prev };
      lines.forEach((line, i) => {
        const target = filtered[r + i];
        if (!target) return;
        line.split('\t').forEach((cell, j) => {
          const field = FIELDS[fi + j];
          if (!field) return;
          next[target.row.id] = { ...next[target.row.id], [field]: cell.trim() };
        });
      });
      return next;
    });
  };

  const sellDatesInMonth = sellImp?.dates.filter((d) => d.startsWith(monthId)) ?? [];

  const inputCell = (rowId: number, field: Field, r: number, fi: number) => (
    <td key={field} className={cn('px-1.5! py-1!', field === 'delivered' || field === 'note' ? 'bg-amber-50/30' : 'bg-brand-50/30')}>
      <input
        data-r={r}
        data-f={fi}
        value={value(rowId, field)}
        onChange={(e) => setValue(rowId, field, e.target.value)}
        onKeyDown={(e) => onKeyDown(e, r, fi)}
        onPaste={(e) => onPaste(e, r, fi)}
        onFocus={(e) => e.target.select()}
        inputMode={field === 'note' ? 'text' : 'numeric'}
        className={cn(
          'w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-sm outline-none transition hover:border-slate-300 focus:border-brand-500 focus:ring-2 focus:ring-brand-100',
          field === 'note' ? 'text-left' : 'text-right tabular-nums',
          drafts[rowId]?.[field] !== undefined && 'border-amber-400 bg-amber-50 font-medium',
        )}
      />
    </td>
  );

  return (
    <div className="flex h-full flex-col gap-4">
      <PageHeader
        title="Nhập hằng ngày"
        description="Import sell-in và tồn kho từ Excel, nhập tay trả hàng thực tế và ghi chú. Số mới nhập có viền vàng cho đến khi bấm Lưu."
      />
      <Card bodyClassName="p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1">
            <Button variant="secondary" disabled={idx <= 0} onClick={() => changeDate(days[idx - 1])}>
              <ChevronLeft size={16} />
            </Button>
            <Input type="date" value={date} min={days[0]} max={days[days.length - 1]} onChange={(e) => e.target.value && changeDate(e.target.value)} />
            <Button variant="secondary" disabled={idx >= days.length - 1} onClick={() => changeDate(days[idx + 1])}>
              <ChevronRight size={16} />
            </Button>
          </div>
          <div className="text-sm text-slate-600">
            Đang nhập cho <b>{WEEKDAY[new Date(date + 'T00:00:00').getDay()]}, {dmy(date)}</b>
          </div>
          <div className="flex-1" />
          {msg && <span className="text-sm text-emerald-600">{msg}</span>}
          {dirtyCount > 0 && <span className="text-sm text-amber-700">{dirtyCount} dòng chưa lưu</span>}
          {dirtyCount > 0 && (
            <Button variant="ghost" onClick={() => setDrafts({})}>
              Hủy thay đổi
            </Button>
          )}
          <Button onClick={() => save.mutate()} disabled={!dirtyCount || save.isPending}>
            <Save size={16} /> {save.isPending ? 'Đang lưu…' : 'Lưu (Ctrl+S)'}
          </Button>
        </div>

        {/* Import từ Excel */}
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
          <Button variant="secondary" onClick={() => sellRef.current?.click()} disabled={sellM.isPending}>
            <FileSpreadsheet size={16} className="text-emerald-600" /> {sellM.isPending ? 'Đang đọc…' : 'Import sell-in'}
          </Button>
          <label className="flex items-center gap-1.5 text-xs text-slate-600">
            <input type="checkbox" checked={includePending} onChange={(e) => setIncludePending(e.target.checked)} />
            Tính cả đơn "Chờ duyệt"
          </label>
          <span className="h-5 w-px bg-slate-300" />
          <Button variant="secondary" onClick={() => stockRef.current?.click()} disabled={stockM.isPending}>
            <FileSpreadsheet size={16} className="text-emerald-600" /> {stockM.isPending ? 'Đang đọc…' : 'Import tồn kho'}
          </Button>
          <span className="text-xs text-slate-500">Số được điền vào ô (viền vàng) cho ngày đang chọn, kiểm tra rồi bấm Lưu.</span>
          <input
            ref={sellRef}
            type="file"
            accept=".xlsx,.xlsm"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) sellM.mutate(file);
              e.target.value = '';
            }}
          />
          <input
            ref={stockRef}
            type="file"
            accept=".xlsx,.xlsm"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) stockM.mutate(file);
              e.target.value = '';
            }}
          />
        </div>
        <ErrorBox error={sellM.error || stockM.error || saveAllSellIn.error} />

        {sellImp && (
          <div className="mt-2 rounded-md border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-xs text-slate-700">
            <div className="flex flex-wrap items-center gap-2">
              <b>Sell-in:</b> {sellImp.fileName} · {n(sellImp.summary.matchedQty)} SP khớp kế hoạch trong {sellDatesInMonth.length} ngày
              {sellImp.summary.pendingQty > 0 && <> · bỏ qua {n(sellImp.summary.pendingQty)} SP đơn chờ duyệt</>}
              {sellImp.summary.outside > 0 && <> · {sellImp.summary.outside} dòng ngoài tháng</>}
              <span className="flex-1" />
              <Button
                variant="secondary"
                className="py-1! text-xs"
                disabled={saveAllSellIn.isPending}
                onClick={() => {
                  if (confirm(`Lưu sell-in từ file cho TẤT CẢ các ngày trong tháng (ghi đè số sell-in đã nhập nếu khác)?`)) saveAllSellIn.mutate();
                }}
              >
                {saveAllSellIn.isPending ? 'Đang lưu…' : 'Lưu sell-in cả tháng'}
              </Button>
              <button className="text-slate-400 hover:text-slate-600" onClick={() => setSellImp(null)} title="Đóng">
                <X size={14} />
              </button>
            </div>
            {(sellImp.unmatchedCustomers.length > 0 || sellImp.unmatchedProducts.length > 0) && (
              <details className="mt-1">
                <summary className="cursor-pointer text-amber-800">
                  Không khớp kế hoạch: {sellImp.unmatchedCustomers.length} khách, {sellImp.unmatchedProducts.length} mã (bấm để xem)
                </summary>
                <div className="mt-1 grid gap-3 md:grid-cols-2">
                  <ul className="space-y-0.5">
                    {sellImp.unmatchedCustomers.map((c) => (
                      <li key={c.name}>
                        Khách <b>{c.name}</b>: {n(c.qty)} SP
                      </li>
                    ))}
                  </ul>
                  <ul className="max-h-40 space-y-0.5 overflow-auto">
                    {sellImp.unmatchedProducts.map((p) => (
                      <li key={p.customer + p.code}>
                        {p.customer} · <span className="font-mono">{p.code}</span>: {n(p.qty)} SP
                      </li>
                    ))}
                  </ul>
                </div>
              </details>
            )}
          </div>
        )}

        {stockImp && (
          <div className="mt-2 rounded-md border border-sky-200 bg-sky-50/60 px-3 py-2 text-xs text-slate-700">
            <div className="flex flex-wrap items-center gap-2">
              <b>Tồn kho:</b> {stockImp.fileName} · điền {stockImp.rows.length} mã cho ngày {dm(stockImp.date)} · {stockImp.missing} mã trong kế hoạch không có
              trong file · {stockImp.unmatched} dòng của file không thuộc kế hoạch
              <span className="flex-1" />
              <button className="text-slate-400 hover:text-slate-600" onClick={() => setStockImp(null)} title="Đóng">
                <X size={14} />
              </button>
            </div>
            {(stockImp.shared.length > 0 || stockImp.warnings.length > 0) && (
              <details className="mt-1">
                <summary className="cursor-pointer text-amber-800">
                  {stockImp.shared.length} mã bán cho nhiều khách (tồn gán cho khách có FC lớn nhất){stockImp.warnings.length ? `, ${stockImp.warnings.length} lưu ý` : ''}
                </summary>
                <div className="mt-1">{[...stockImp.shared, ...stockImp.warnings].join(' · ')}</div>
              </details>
            )}
          </div>
        )}

        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <SummaryBox
            label={`Hôm nay (${dm(date)})`}
            value={tot.dayPct}
            level={ratioLevel(tot.dayPct, data!.settings)}
            text={`Bán ${n(tot.daySellIn)} / chỉ tiêu ngày ${n(tot.dayTarget)}`}
          />
          <SummaryBox
            label="Tiến độ lũy kế"
            value={tot.cumPct}
            level={ratioLevel(tot.cumPct, data!.settings)}
            text={`Đã bán ${n(tot.sellIn)} / cần ${n(tot.cumTarget)} đến hôm nay`}
          />
          <SummaryBox label="Để kịp FC tháng" value={null} level="gray" big={`~${n(tot.requiredDaily)}/ngày`} text={`Còn thiếu ${n(Math.max(0, tot.fcInternal - tot.sellIn))} so với FC ${n(tot.fcInternal)}`} />
        </div>
        <div className="mt-3">
          <Filters f={f} setF={setF} customers={customers} count={filtered.length} />
        </div>
        <ErrorBox error={save.error} />
        <p className="mt-2 text-xs text-slate-400">
          Sell-in là số <b>trong ngày</b> · Tổng tồn = Tồn MB + Tồn MN · Enter / ↑↓ để di chuyển · dán (Ctrl+V) được cả cột từ Excel · để trống ô rồi Lưu để xóa số.
        </p>
      </Card>

      <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="tbl">
          <thead>
            <tr>
              <th className="sticky left-0 z-20 min-w-60">Sản phẩm</th>
              <th>Khách</th>
              <th className="num">FC nội bộ</th>
              <th className="num min-w-28 bg-brand-100! pr-4! text-brand-800!">Sell-in</th>
              <th className="num min-w-28 bg-brand-100! pr-4! text-brand-800!">Tồn MB</th>
              <th className="num min-w-28 bg-brand-100! pr-4! text-brand-800!">Tồn MN</th>
              <th className="num min-w-24 bg-brand-200! text-brand-900!">Tổng tồn</th>
              <th className="num min-w-28 bg-amber-100! pr-4! text-amber-800!">Trả hàng TT</th>
              <th className="min-w-56 bg-amber-100! pl-4! text-amber-800!">Ghi chú</th>
              <th className="num" title="Sell-in trong ngày so với chỉ tiêu ngày = FC nội bộ ÷ số ngày làm việc">
                Hôm nay
              </th>
              <th className="num" title="Sell-in lũy kế so với chỉ tiêu lũy kế đến ngày đang nhập">
                Tiến độ lũy kế
              </th>
              <th className="num">% FC tháng</th>
              <th className="num">Tồn sổ sách</th>
              <th>Trạng thái</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map(({ row, m }, r) => {
              const dirty = !!drafts[row.id];
              const total = totalOf(row.id);
              return (
                <tr key={row.id} className={cn('group', dirty && '[&>td]:bg-amber-50/70')}>
                  <td className={cn('sticky left-0 z-10 max-w-64 group-hover:bg-brand-50', dirty ? 'bg-amber-50' : 'bg-white')}>
                    <ProductCell code={row.productCode} name={row.productName} isKey={row.isKey} />
                  </td>
                  <td>
                    <CustomerTag name={row.customer} />
                  </td>
                  <td className="num">{n(row.fcInternal)}</td>
                  {inputCell(row.id, 'sellIn', r, 0)}
                  {inputCell(row.id, 'stockNorth', r, 1)}
                  {inputCell(row.id, 'stockSouth', r, 2)}
                  <td className="num bg-brand-50 font-semibold text-brand-900">{total == null ? '' : n(total)}</td>
                  {inputCell(row.id, 'delivered', r, 3)}
                  {inputCell(row.id, 'note', r, 4)}
                  <td className="num">
                    <RatioPill
                      value={m.dayPct}
                      level={m.dayLevel}
                      sub={m.dayTarget ? `chỉ tiêu ${n(m.dayTarget)}` : undefined}
                      title={m.dayPct == null ? 'Chưa nhập sell-in hoặc ngày nghỉ' : `Bán ${n(m.daySellIn)} / chỉ tiêu ngày ${n(m.dayTarget)}`}
                    />
                  </td>
                  <td className="num">
                    <RatioPill
                      value={m.cumPct}
                      level={m.cumLevel}
                      sub={`${n(m.sellInMTD)} / ${n(m.cumTarget)}`}
                      title={m.requiredDaily != null ? `Cần bán ~${n(m.requiredDaily)}/ngày để kịp FC tháng` : undefined}
                    />
                  </td>
                  <td className="num">{pct(m.pct)}</td>
                  <td className="num text-slate-500">{n(m.bookStock)}</td>
                  <td>
                    <LevelBadge level={m.level} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function SummaryBox({ label, value, level, text, big }: { label: string; value: number | null; level: 'red' | 'yellow' | 'green' | 'gray'; text: string; big?: string }) {
  const cls = { green: 'border-emerald-200 bg-emerald-50', yellow: 'border-amber-200 bg-amber-50', red: 'border-rose-200 bg-rose-50', gray: 'border-slate-200 bg-slate-50' }[level];
  const txt = { green: 'text-emerald-700', yellow: 'text-amber-700', red: 'text-rose-700', gray: 'text-slate-700' }[level];
  return (
    <div className={cn('rounded-lg border px-3 py-2', cls)}>
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className={cn('text-xl font-semibold tabular-nums', txt)}>{big ?? (value == null ? '–' : `${Math.round(value * 100)}%`)}</div>
      <div className="text-xs text-slate-500">{text}</div>
    </div>
  );
}
