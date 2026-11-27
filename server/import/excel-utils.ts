import type ExcelJS from 'exceljs';
import { pad, toISODate } from '../../shared/calc';

/** Lấy giá trị "thật" của ô ExcelJS (kết quả công thức, rich text, hyperlink...) */
export function cellValue(v: ExcelJS.CellValue | undefined): unknown {
  if (v == null) return null;
  if (v instanceof Date) return v;
  if (typeof v === 'object') {
    const o = v as unknown as Record<string, unknown>;
    if ('error' in o) return null;
    if ('result' in o) return cellValue(o.result as ExcelJS.CellValue);
    if ('formula' in o || 'sharedFormula' in o) return null;
    if ('richText' in o) return (o.richText as { text: string }[]).map((t) => t.text).join('');
    if ('text' in o) return o.text;
    return null;
  }
  return v;
}

export function getCell(ws: ExcelJS.Worksheet, row: number, col: number) {
  return cellValue(ws.getRow(row).getCell(col).value);
}

export function text(v: unknown): string {
  if (v == null) return '';
  if (v instanceof Date) return toISODate(v);
  return String(v).replace(/\s+/g, ' ').trim();
}

export function num(v: unknown): number {
  if (v == null || v === '') return 0;
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  const s = String(v).replace(/\s/g, '').replace(/,/g, '');
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

export function int(v: unknown): number {
  return Math.round(num(v));
}

/** Chuẩn hóa mã hàng: 2353779 (số) và '2353779' (chuỗi) là một */
export function normCode(v: unknown): string {
  if (v == null) return '';
  if (typeof v === 'number') return String(Math.round(v));
  return String(v).replace(/\s+/g, '').toUpperCase();
}

/** Chuẩn hóa tiêu đề cột để so khớp */
export function normHeader(v: unknown): string {
  return text(v).normalize('NFC');
}

/** Đọc ngày từ ô: Date, số serial Excel, hoặc chuỗi dd/mm/yyyy */
export function parseDate(v: unknown, fallbackYear?: number): string | null {
  if (v == null || v === '') return null;
  if (v instanceof Date) {
    // ExcelJS trả Date theo UTC
    return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`;
  }
  if (typeof v === 'number' && v > 20000 && v < 80000) {
    const d = new Date(Date.UTC(1899, 11, 30) + v * 86400000);
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  }
  const m = String(v).trim().match(/^(\d{1,2})[/\-.](\d{1,2})(?:[/\-.](\d{2,4}))?$/);
  if (m) {
    let y = m[3] ? Number(m[3]) : fallbackYear;
    if (!y) return null;
    if (y < 100) y += 2000;
    return `${y}-${pad(Number(m[2]))}-${pad(Number(m[1]))}`;
  }
  return null;
}

function parseQty(s: string, k?: string) {
  const n = Number(s.replace(',', '.'));
  if (!Number.isFinite(n)) return 0;
  return Math.round(k ? n * 1000 : n);
}

/**
 * Tách lịch SX ghi bằng chữ thành nhiều đợt, ví dụ:
 *  "15/12: 6k\n22/12: 4k"  -> [{15/12, 6000}, {22/12, 4000}]
 *  "16: 2,9k & 23: 9k"     -> [{16/MM, 2900}, {23/MM, 9000}]
 */
export function parseScheduleText(raw: string, monthId: string): { qty: number; date: string }[] {
  const [y, m] = monthId.split('-').map(Number);
  const out: { qty: number; date: string }[] = [];
  const full = /(\d{1,2})\/(\d{1,2})(?:\/\d{2,4})?\s*[:\-]\s*([\d.,]+)\s*(k)?/gi;
  let r: RegExpExecArray | null;
  while ((r = full.exec(raw))) {
    out.push({ date: `${y}-${pad(Number(r[2]))}-${pad(Number(r[1]))}`, qty: parseQty(r[3], r[4]) });
  }
  if (out.length) return out;
  const dayOnly = /(?:^|[^\d/])(\d{1,2})\s*:\s*([\d.,]+)\s*(k)?/gi;
  while ((r = dayOnly.exec(raw))) {
    const d = Number(r[1]);
    if (d >= 1 && d <= 31) out.push({ date: `${y}-${pad(m)}-${pad(d)}`, qty: parseQty(r[2], r[3]) });
  }
  return out;
}
