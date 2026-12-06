import ExcelJS from 'exceljs';
import { getCell, int, normCode, normHeader, parseDate, text } from './excel-utils';

/**
 * Đọc file dữ liệu hằng ngày:
 *  - Bảng kê đơn đặt hàng bán  -> sell-in theo (khách, mã, ngày)
 *  - Tồn kho nội bộ (sheet TM) -> tồn kho miền Bắc / miền Nam / tổng theo mã
 */

function findHeader(ws: ExcelJS.Worksheet, required: RegExp[], optional: RegExp[] = [], maxRow = 15) {
  for (let r = 1; r <= Math.min(maxRow, ws.rowCount); r++) {
    const all = [...required, ...optional];
    const cols: (number | undefined)[] = [];
    ws.getRow(r).eachCell((_cell, c) => {
      const v = normHeader(getCell(ws, r, c));
      all.forEach((re, i) => {
        if (cols[i] == null && re.test(v)) cols[i] = c;
      });
    });
    if (required.every((_, i) => cols[i] != null)) return { row: r, cols };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Sell-in
// ---------------------------------------------------------------------------
export interface SellInLine {
  customerName: string;
  productCode: string;
  date: string;
  qty: number;
  pending: boolean;
}

export function parseSellIn(wb: ExcelJS.Workbook, monthId: string) {
  const [y] = monthId.split('-').map(Number);
  for (const ws of wb.worksheets) {
    const h = findHeader(
      ws,
      [/^Mã thương mại$/i, /^Số lượng$/i, /^Ngày$/i],
      [/^Tên khách$/i, /^Trạng thái$/i, /^Mã hàng$/i, /^Tên khách chi tiết$/i],
    );
    if (!h) continue;
    const [cCode, cQty, cDate, cCust, cStatus, cItem, cCustDetail] = h.cols;
    const lines: SellInLine[] = [];
    let outside = 0;
    for (let r = h.row + 1; r <= ws.rowCount; r++) {
      const code = normCode(getCell(ws, r, cCode!)) || (cItem ? normCode(getCell(ws, r, cItem)) : '');
      const qty = int(getCell(ws, r, cQty!));
      const date = parseDate(getCell(ws, r, cDate!), y);
      if (!code || !qty || !date) continue;
      if (!date.startsWith(monthId)) outside++;
      const customerName = (cCust && text(getCell(ws, r, cCust))) || (cCustDetail && text(getCell(ws, r, cCustDetail))) || '';
      const status = cStatus ? text(getCell(ws, r, cStatus)) : '';
      lines.push({ customerName, productCode: code, date, qty, pending: /chờ/i.test(status) });
    }
    return { sheet: ws.name, lines, outside };
  }
  throw new Error('Không nhận diện được file sell-in: cần các cột "Ngày", "Mã thương mại", "Số lượng" (Bảng kê đơn đặt hàng bán).');
}

// ---------------------------------------------------------------------------
// Tồn kho
// ---------------------------------------------------------------------------
export interface StockLine {
  productCode: string;
  altCode: string;
  north: number;
  south: number;
  total: number;
  row: number;
}

export function parseStock(wb: ExcelJS.Workbook) {
  for (const ws of wb.worksheets) {
    const h = findHeader(ws, [/^TK\s*MN$/i, /^TK\s*MB$/i, /^Mã hàng/i], [/^Tổng tồn/i, /^Mã hàng KH/i], 20);
    if (!h) continue;
    const [cSouth, cNorth, cCode, cTotal, cAlt] = h.cols;
    const lines: StockLine[] = [];
    for (let r = h.row + 1; r <= ws.rowCount; r++) {
      const productCode = normCode(getCell(ws, r, cCode!));
      if (!productCode) continue;
      const north = int(getCell(ws, r, cNorth!));
      const south = int(getCell(ws, r, cSouth!));
      const total = cTotal ? int(getCell(ws, r, cTotal)) : north + south;
      lines.push({ productCode, altCode: cAlt ? normCode(getCell(ws, r, cAlt)) : '', north, south, total, row: r });
    }
    return { sheet: ws.name, lines };
  }
  throw new Error('Không nhận diện được file tồn kho: cần các cột "Mã hàng", "TK MB", "TK MN".');
}

// ---------------------------------------------------------------------------
// Khớp tên khách trong file bán hàng với khách trong kế hoạch tháng
// ---------------------------------------------------------------------------
const plain = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'D')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

const CUSTOMER_ALIASES: { match: RegExp; keys: string[] }[] = [
  { match: /DIENMAYXANH|DMX/, keys: ['DMX'] },
  { match: /CAOPHONG/, keys: ['CP', 'CAOPHONG'] },
  { match: /MRDIY/, keys: ['MRDIY'] },
  // Thiso Retail là đơn vị vận hành Emart
  { match: /THISO|EMART/, keys: ['EMART'] },
];

/** Trả về các khách trong kế hoạch có thể ứng với tên khách trong file, theo thứ tự ưu tiên */
export function matchCustomers(fileName: string, planCustomers: string[]): string[] {
  const f = plain(fileName);
  const exact = planCustomers.filter((c) => plain(c) === f);
  if (exact.length) return exact;
  for (const a of CUSTOMER_ALIASES) {
    if (!a.match.test(f)) continue;
    const hits = planCustomers.filter((c) => a.keys.some((k) => plain(c) === k));
    const prefix = planCustomers.filter((c) => !hits.includes(c) && a.keys.some((k) => plain(c).startsWith(k)));
    return [...hits, ...prefix];
  }
  return [];
}

/** Mã gốc: bỏ hậu tố kiểu "-DG", ".CM" (2353718E-DG -> 2353718E) */
export function baseCode(code: string): string {
  const m = code.match(/^(.+?)[-.][A-Z]{1,3}$/);
  return m ? m[1] : code;
}

/** Các cách viết của 1 mã để so khớp: nguyên mã, rồi mã gốc */
export function codeVariants(code: string): string[] {
  const b = baseCode(code);
  return b === code ? [code] : [code, b];
}
