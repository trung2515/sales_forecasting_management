import { useMemo, useState } from 'react';
import type { ComputedRow } from '../lib/app-state';
import { Input, Select } from './ui';

export interface FilterState {
  customer: string;
  q: string;
  status: '' | 'alert' | 'red' | 'yellow' | 'green';
  keyOnly: boolean;
}

export function useFilters(rows: ComputedRow[]) {
  const [f, setF] = useState<FilterState>({ customer: '', q: '', status: '', keyOnly: false });
  const customers = useMemo(() => [...new Set(rows.map((r) => r.row.customer))].sort(), [rows]);
  const filtered = useMemo(() => {
    const q = f.q.trim().toLowerCase();
    return rows.filter(({ row, m }) => {
      if (f.customer && row.customer !== f.customer) return false;
      if (f.keyOnly && !row.isKey) return false;
      if (f.status === 'alert' && !m.alerts.length) return false;
      if ((f.status === 'red' || f.status === 'yellow' || f.status === 'green') && m.level !== f.status) return false;
      if (q && !row.productCode.toLowerCase().includes(q) && !row.productName.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [rows, f]);
  return { f, setF, customers, filtered };
}

export function Filters({ f, setF, customers, count }: { f: FilterState; setF: (f: FilterState) => void; customers: string[]; count: number }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input placeholder="Tìm mã / tên hàng…" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} className="w-60" />
      <Select value={f.customer} onChange={(e) => setF({ ...f, customer: e.target.value })}>
        <option value="">Tất cả khách</option>
        {customers.map((c) => (
          <option key={c}>{c}</option>
        ))}
      </Select>
      <Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as FilterState['status'] })}>
        <option value="">Mọi trạng thái</option>
        <option value="alert">Có cảnh báo</option>
        <option value="red">Không đạt</option>
        <option value="yellow">Cần chú ý</option>
        <option value="green">Đạt</option>
      </Select>
      <label className="flex items-center gap-1.5 text-sm text-slate-600">
        <input type="checkbox" checked={f.keyOnly} onChange={(e) => setF({ ...f, keyOnly: e.target.checked })} /> Chỉ hàng key
      </label>
      <span className="text-xs text-slate-500">{count} dòng</span>
    </div>
  );
}
