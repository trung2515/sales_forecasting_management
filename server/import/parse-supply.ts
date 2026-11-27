import ExcelJS from 'exceljs';
import type { BatchDTO, ImportPreviewRow } from '../../shared/types';
import { cellValue, getCell, int, normCode, normHeader, num, parseDate, parseScheduleText, text } from './excel-utils';

/**
 * Đọc file "Rà soát cung ứng ..." (file số 2).
 * Mỗi tháng là một khối cột: FC KH Tm.yy | FC Tháng m.yy | Tồn đầu kỳ | Lịch SX Tháng m (SL, Ngày) | ...
 */

export interface SupplyResult {
  sheet: string;
  sheets: string[];
  columns: Record<string, string>;
  rows: ImportPreviewRow[];
  warnings: string[];
}

function colName(n: number) {
  let s = '';
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function findHeaderRow(ws: ExcelJS.Worksheet): number | null {
  const max = Math.min(ws.rowCount, 15);
  for (let r = 1; r <= max; r++) {
    for (let c = 1; c <= 6; c++) {
      if (normHeader(getCell(ws, r, c)).toUpperCase() === 'STT') return r;
    }
  }
  return null;
}

function headerMap(ws: ExcelJS.Worksheet, hr: number) {
  const row = ws.getRow(hr);
  const list: { col: number; label: string }[] = [];
  row.eachCell({ includeEmpty: false }, (cell, col) => {
    const label = normHeader(cellValue(cell.value));
    if (label) list.push({ col, label });
  });
  return list;
}

function findMonthBlock(headers: { col: number; label: string }[], month: number, yy: number) {
  const mRe = `0?${month}`;
  const yRe = String(yy).padStart(2, '0');
  const fcKH = headers.find((h) => new RegExp(`^FC\\s*KH\\s*T${mRe}\\.${yRe}\\b`, 'i').test(h.label));
  const fcIn = headers.find((h) => new RegExp(`^FC\\s*Tháng\\s*${mRe}\\.${yRe}\\b`, 'i').test(h.label));
  if (!fcIn) return null;
  const after = headers.filter((h) => h.col > fcIn.col);
  const sx = after.find((h) => /^Lịch\s*SX/i.test(h.label));
  // Mẫu cũ: "Tồn đầu kỳ" nằm sau FC Tháng. Mẫu tinh giản: "Tồn cuối kỳ" (tháng trước) nằm ngay trước FC KH.
  let opening = after.find((h) => /^Tồn/i.test(h.label) && (!sx || h.col < sx.col));
  if (!opening) {
    const start = Math.min(fcIn.col, fcKH?.col ?? fcIn.col);
    opening = headers.filter((h) => h.col < start && /^Tồn/i.test(h.label)).pop();
  }
  return { fcKH, fcIn, opening, sx };
}

export function supplySheetCandidates(wb: ExcelJS.Workbook, monthId: string) {
  const [y, m] = monthId.split('-').map(Number);
  const res: string[] = [];
  wb.eachSheet((ws) => {
    const hr = findHeaderRow(ws);
    if (!hr) return;
    if (findMonthBlock(headerMap(ws, hr), m, y % 100)) res.push(ws.name);
  });
  return res;
}

export function parseSupply(wb: ExcelJS.Workbook, monthId: string, preferSheet?: string): SupplyResult {
  const [y, m] = monthId.split('-').map(Number);
  const yy = y % 100;
  const warnings: string[] = [];
  const sheets = supplySheetCandidates(wb, monthId);
  if (!sheets.length) {
    throw new Error(`Không tìm thấy cột "FC Tháng ${m}.${yy}" trong file rà soát cung ứng. Kiểm tra lại tháng đã chọn.`);
  }
  // Ưu tiên sheet người dùng chọn, sau đó sheet đang hiện (không ẩn) đầu tiên
  let sheetName = preferSheet && sheets.includes(preferSheet) ? preferSheet : undefined;
  if (!sheetName) {
    sheetName = sheets.find((n) => wb.getWorksheet(n)?.state === 'visible') ?? sheets[0];
  }
  const ws = wb.getWorksheet(sheetName)!;
  const hr = findHeaderRow(ws)!;
  const headers = headerMap(ws, hr);
  const block = findMonthBlock(headers, m, yy)!;

  const find = (re: RegExp) => headers.find((h) => re.test(h.label));
  const cKH = find(/^KH$/i);
  const cCustCode = find(/^Mã hàng KH/i);
  const cCode = find(/^Mã hàng$/i);
  const cName = find(/^Tên hàng/i);
  const cPrice = find(/^Giá hóa đơn \d/i) ?? find(/^Giá hóa đơn/i);
  if (!cCode || !cName) throw new Error('Không tìm thấy cột "Mã hàng" / "Tên hàng" trong file rà soát cung ứng.');
  if (!block.opening) warnings.push('Không tìm thấy cột Tồn đầu kỳ cho tháng này, tồn đầu = 0.');
  if (!block.fcKH) warnings.push('Không tìm thấy cột FC KH cho tháng này.');

  const columns: Record<string, string> = {};
  const note = (k: string, h?: { col: number; label: string }) => {
    if (h) columns[k] = `${colName(h.col)} – ${h.label}`;
  };
  note('Khách hàng', cKH);
  note('Mã hàng', cCode);
  note('Tên hàng', cName);
  note('Giá', cPrice);
  note('FC khách hàng', block.fcKH);
  note('FC nội bộ', block.fcIn);
  note('Tồn đầu kỳ', block.opening);
  note('Lịch SX (SL)', block.sx);
  if (block.sx) columns['Lịch SX (Ngày)'] = colName(block.sx.col + 1);

  const map = new Map<string, ImportPreviewRow>();
  let skipped = 0;
  for (let r = hr + 1; r <= ws.rowCount; r++) {
    const code = normCode(getCell(ws, r, cCode.col));
    const name = text(getCell(ws, r, cName.col));
    if (!code || !name || name.toUpperCase() === 'TỔNG') continue;
    const customer = (cKH && text(getCell(ws, r, cKH.col))) || 'Khác';
    const fcIn = int(getCell(ws, r, block.fcIn.col));
    const fcKH = block.fcKH ? int(getCell(ws, r, block.fcKH.col)) : 0;
    const opening = block.opening ? Math.max(0, int(getCell(ws, r, block.opening.col))) : 0;
    const issues: string[] = [];

    const batches: BatchDTO[] = [];
    if (block.sx) {
      const qty = int(getCell(ws, r, block.sx.col));
      const rawDate = getCell(ws, r, block.sx.col + 1);
      if (qty > 0) {
        const d = parseDate(rawDate, y);
        if (d) batches.push({ qty, date: d });
        else if (rawDate != null && rawDate !== '' && rawDate !== 0) {
          const raw = text(rawDate);
          const parts = parseScheduleText(String(rawDate), monthId);
          if (parts.length) {
            batches.push(...parts.map((p) => ({ ...p, note: raw })));
            const sum = parts.reduce((t, p) => t + p.qty, 0);
            if (sum < qty) batches.push({ qty: qty - sum, date: null, note: 'Phần còn lại chưa rõ ngày' });
            issues.push(`Ngày SX dạng chữ "${raw}" đã tách thành ${parts.length} đợt${sum !== qty ? ` (tổng ${sum} ≠ ${qty})` : ''}`);
          } else {
            batches.push({ qty, date: null, note: raw });
            issues.push(`Không đọc được ngày SX "${raw}"`);
          }
        } else {
          batches.push({ qty, date: null });
          issues.push('Có lịch SX nhưng chưa có ngày');
        }
      }
    }

    if (!fcIn && !fcKH && !opening && !batches.length) {
      skipped++;
      continue;
    }

    const key = `${customer}||${code}`;
    const existing = map.get(key);
    if (existing) {
      existing.fcInternal += fcIn;
      existing.fcCustomer += fcKH;
      existing.openingStock += opening;
      existing.batches.push(...batches);
      existing.issues.push(`Mã bị trùng dòng (dòng ${r}), đã cộng dồn`);
      continue;
    }
    map.set(key, {
      customer,
      customerCode: cCustCode ? text(getCell(ws, r, cCustCode.col)) || null : null,
      productCode: code,
      productName: name,
      price: cPrice ? num(getCell(ws, r, cPrice.col)) : 0,
      openingStock: opening,
      fcInternal: fcIn,
      fcCustomer: fcKH,
      batches,
      factoryReturnQty: null,
      factoryReturnDate: null,
      isKey: false,
      channel: null,
      issues,
    });
  }
  if (skipped) warnings.push(`Bỏ qua ${skipped} mã không có FC, tồn và lịch SX trong tháng.`);
  return { sheet: sheetName, sheets, columns, rows: [...map.values()], warnings };
}
