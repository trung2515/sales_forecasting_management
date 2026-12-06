import type { EntryDTO, ImportPreview, MonthBoardDTO, Settings, BatchDTO } from '../../../shared/types';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const ct = res.headers.get('content-type') ?? '';
  const body = ct.includes('application/json') ? await res.json() : await res.text();
  if (!res.ok) {
    const msg = typeof body === 'object' && body && 'error' in body ? String(body.error) : `Lỗi ${res.status}`;
    throw new Error(msg);
  }
  return body as T;
}

const json = (method: string, data: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(data),
});

export interface MonthInfo {
  id: string;
  rows: number;
  lastImport: { at: string; files: string } | null;
}

export type PreviewResponse = ImportPreview & { supplySheets: string[] };

export interface SellInImport {
  sheet: string;
  byDate: Record<string, Record<number, number>>;
  /** Tổng toàn bộ file theo dòng kế hoạch (không phân biệt ngày đơn hàng) */
  total: Record<number, number>;
  fileDates: { min: string | null; max: string | null; count: number };
  dates: string[];
  summary: { lines: number; matchedQty: number; pendingQty: number; outside: number };
  unmatchedCustomers: { name: string; qty: number }[];
  unmatchedProducts: { customer: string; code: string; qty: number }[];
}

export interface StockImport {
  sheet: string;
  rows: { planRowId: number; north: number; south: number; total: number }[];
  unmatched: number;
  missing: number;
  shared: string[];
  warnings: string[];
}

export const api = {
  importSellIn: (form: FormData) => request<SellInImport>('/api/daily-import/sell-in', { method: 'POST', body: form }),
  importStock: (form: FormData) => request<StockImport>('/api/daily-import/stock', { method: 'POST', body: form }),
  months: () => request<MonthInfo[]>('/api/months'),
  deleteMonth: (id: string) => request(`/api/months/${id}`, { method: 'DELETE' }),
  board: (monthId: string) => request<MonthBoardDTO>(`/api/months/${monthId}/board`),
  saveEntries: (entries: Partial<EntryDTO>[]) => request<{ saved: number; removed: number }>('/api/entries', json('PUT', { entries })),
  saveBatches: (planRowId: number, batches: BatchDTO[]) => request(`/api/plan-rows/${planRowId}/batches`, json('PUT', { batches })),
  saveRowNote: (planRowId: number, note: string | null) => request(`/api/plan-rows/${planRowId}`, json('PATCH', { note })),
  settings: () => request<Settings>('/api/settings'),
  saveSettings: (s: Settings) => request<Settings>('/api/settings', json('PUT', s)),
  preview: (form: FormData) => request<PreviewResponse>('/api/import/preview', { method: 'POST', body: form }),
  commit: (preview: ImportPreview, applyMes: boolean) =>
    request<{ created: number; updated: number; mesApplied: number; rows: number }>('/api/import/commit', json('POST', { preview, applyMes })),
  exportUrl: (monthId: string, asOf: string) => `/api/months/${monthId}/export?asOf=${asOf}`,
};
