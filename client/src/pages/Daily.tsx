import { useEffect, useMemo, useState, type ClipboardEvent, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Save } from 'lucide-react';
import { clampAsOf, computeRow, monthDays } from '../../../shared/calc';
import type { EntryDTO } from '../../../shared/types';
import { Filters, useFilters } from '../components/Filters';
import { Button, Card, Empty, ErrorBox, Input, LevelBadge } from '../components/ui';
import { api } from '../lib/api';
import { useAppState, useBoard, type ComputedRow } from '../lib/app-state';
import { cn, dmy, n, parseNum, pct } from '../lib/format';

const FIELDS = ['delivered', 'sellIn', 'stockActual', 'note'] as const;
type Field = (typeof FIELDS)[number];
type Draft = Partial<Record<Field, string>>;

const WEEKDAY = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

export function DailyPage() {
  const { monthId, asOf } = useAppState();
  const { data, isLoading, error } = useBoard();
  const qc = useQueryClient();
  const [date, setDate] = useState(asOf);
  const [drafts, setDrafts] = useState<Record<number, Draft>>({});
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    if (monthId) setDate((d) => (d.startsWith(monthId) ? d : clampAsOf(monthId, asOf)));
  }, [monthId, asOf]);

  // Chỉ số tính đến ngày đang nhập (bao gồm số chưa lưu để thấy ngay kết quả)
  const computed = useMemo<ComputedRow[]>(() => {
    if (!data) return [];
    const draftEntries: EntryDTO[] = [];
    const others = data.entries.filter((e) => !(e.date === date && drafts[e.planRowId]));
    for (const [id, d] of Object.entries(drafts)) {
      const cur = data.entries.find((e) => e.planRowId === Number(id) && e.date === date);
      const pick = (f: 'delivered' | 'sellIn' | 'stockActual') => (d[f] !== undefined ? parseNum(d[f]!) : (cur?.[f] ?? null));
      draftEntries.push({ planRowId: Number(id), date, delivered: pick('delivered'), sellIn: pick('sellIn'), stockActual: pick('stockActual') });
    }
    const entries = [...others, ...draftEntries];
    return data.rows.map((row) => ({ row, m: computeRow(row, entries, date, data.settings) }));
  }, [data, drafts, date]);

  const { f, setF, customers, filtered } = useFilters(computed);
  const entryMap = useMemo(() => {
    const m = new Map<number, EntryDTO>();
    for (const e of data?.entries ?? []) if (e.date === date) m.set(e.planRowId, e);
    return m;
  }, [data, date]);

  const dirtyCount = Object.keys(drafts).length;

  const save = useMutation({
    mutationFn: () => {
      const list: Partial<EntryDTO>[] = Object.entries(drafts).map(([id, d]) => {
        const e: Partial<EntryDTO> = { planRowId: Number(id), date };
        if (d.delivered !== undefined) e.delivered = parseNum(d.delivered);
        if (d.sellIn !== undefined) e.sellIn = parseNum(d.sellIn);
        if (d.stockActual !== undefined) e.stockActual = parseNum(d.stockActual);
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
  };
  const idx = days.indexOf(date);

  const value = (rowId: number, field: Field) => {
    const d = drafts[rowId]?.[field];
    if (d !== undefined) return d;
    const e = entryMap.get(rowId);
    const v = e?.[field];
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

  return (
    <div className="space-y-4">
      <Card>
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
        <div className="mt-3">
          <Filters f={f} setF={setF} customers={customers} count={filtered.length} />
        </div>
        <ErrorBox error={save.error} />
        <p className="mt-2 text-xs text-slate-500">
          Nhập số <b>trong ngày</b> (không phải lũy kế). Tồn thực tế chỉ nhập khi có kiểm kho, hệ thống tự lấy lần kiểm gần nhất. Enter/↑↓ để di chuyển, có thể
          dán (Ctrl+V) cả cột từ Excel. Để trống ô và lưu để xóa số đã nhập.
        </p>
      </Card>

      <div className="max-h-[calc(100vh-290px)] overflow-auto rounded-lg border border-slate-200 bg-white">
        <table className="tbl w-full">
          <thead>
            <tr>
              <th>Mã hàng</th>
              <th>Tên hàng</th>
              <th>Khách</th>
              <th className="num">FC nội bộ</th>
              <th className="num w-28 bg-sky-100! pr-3!">Trả thực tế</th>
              <th className="num w-28 bg-sky-100! pr-3!">Sell-in</th>
              <th className="num w-28 bg-sky-100! pr-3!">Tồn thực tế</th>
              <th className="w-48 bg-sky-100! pl-3!">Ghi chú</th>
              <th className="num">Lũy kế sell-in</th>
              <th className="num">% đạt</th>
              <th className="num">Tồn sổ sách</th>
              <th>Trạng thái</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map(({ row, m }, r) => {
              const dirty = !!drafts[row.id];
              return (
                <tr key={row.id} className={cn(dirty && 'bg-amber-50/70')}>
                  <td className="font-mono text-xs">{row.productCode}</td>
                  <td className="max-w-72 truncate" title={row.productName}>{row.productName}</td>
                  <td className="text-xs">{row.customer}</td>
                  <td className="num">{n(row.fcInternal)}</td>
                  {FIELDS.map((field, fi) => (
                    <td key={field} className={cn('bg-sky-50/40 px-1! py-0.5!', field === 'note' ? 'w-48' : 'w-28')}>
                      <input
                        data-r={r}
                        data-f={fi}
                        value={value(row.id, field)}
                        onChange={(e) => setValue(row.id, field, e.target.value)}
                        onKeyDown={(e) => onKeyDown(e, r, fi)}
                        onPaste={(e) => onPaste(e, r, fi)}
                        onFocus={(e) => e.target.select()}
                        inputMode={field === 'note' ? 'text' : 'numeric'}
                        className={cn(
                          'rounded border border-transparent bg-slate-50 px-2 py-1 text-sm outline-none hover:border-slate-300 focus:border-sky-500 focus:bg-white',
                          'w-full',
                          field === 'note' ? 'text-left' : 'text-right tabular-nums',
                          drafts[row.id]?.[field] !== undefined && 'border-amber-300 bg-amber-50',
                        )}
                      />
                    </td>
                  ))}
                  <td className="num">{n(m.sellInMTD)}</td>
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
