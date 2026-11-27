import ExcelJS from 'exceljs';
import { getCell, int, normCode, normHeader, parseDate, text } from './excel-utils';

/**
 * Đọc file "Lịch trả hàng ..." (file số 1):
 *  - Sheet "Tháng {m}": lịch trả dự kiến của nhà máy (SL trả, ngày dự kiến, kênh)
 *  - Sheet "Hàng key": danh sách mã trọng điểm
 *  - Sheet dữ liệu MES (MEGS...): phiếu hoàn thành theo ngày -> trả thực tế (tùy chọn)
 */

export interface DeliveryResult {
  sheet: string | null;
  /** Lịch trả hàng của nhà máy theo mã: mỗi dòng là một đợt (dùng làm lịch SX) */
  schedule: Map<string, { qty: number; date: string | null; channel: string | null; row: number }[]>;
  keyCodes: Set<string>;
  mes: { productCode: string; date: string; qty: number }[];
  warnings: string[];
}

function findHeader(ws: ExcelJS.Worksheet, labels: RegExp[], maxRow = 10) {
  for (let r = 1; r <= Math.min(maxRow, ws.rowCount); r++) {
    const row = ws.getRow(r);
    const cols: Record<number, number> = {};
    row.eachCell((cell, c) => {
      const v = normHeader(getCell(ws, r, c));
      labels.forEach((re, i) => {
        if (cols[i] == null && re.test(v)) cols[i] = c;
      });
    });
    if (labels.every((_, i) => cols[i] != null)) return { row: r, cols: labels.map((_, i) => cols[i]) };
  }
  return null;
}

export function parseDelivery(wb: ExcelJS.Workbook, monthId: string): DeliveryResult {
  const [y, m] = monthId.split('-').map(Number);
  const warnings: string[] = [];
  const schedule: DeliveryResult['schedule'] = new Map();
  const keyCodes = new Set<string>();
  const mes: DeliveryResult['mes'] = [];

  // 1) Lịch trả theo tháng
  let sheetName: string | null = null;
  const monthSheet = wb.worksheets.find((ws) => new RegExp(`^Tháng\\s*0?${m}$`, 'i').test(ws.name.trim()));
  if (monthSheet) {
    sheetName = monthSheet.name;
    const h = findHeader(monthSheet, [/^Mã hàng$/i, /^Số lượng trả/i, /^Ngày dự kiến trả/i]);
    const hk = h ? findHeader(monthSheet, [/^Kênh$/i]) : null;
    if (!h) warnings.push(`Sheet "${monthSheet.name}" không có cột Mã hàng / Số lượng trả / Ngày dự kiến trả.`);
    else {
      const [cCode, cQty, cDate] = h.cols;
      for (let r = h.row + 1; r <= monthSheet.rowCount; r++) {
        const code = normCode(getCell(monthSheet, r, cCode));
        if (!code) continue;
        const qty = int(getCell(monthSheet, r, cQty));
        const date = parseDate(getCell(monthSheet, r, cDate), y);
        const channel = hk ? text(getCell(monthSheet, r, hk.cols[0])) || null : null;
        if (qty <= 0) continue;
        schedule.set(code, [...(schedule.get(code) ?? []), { qty, date, channel, row: r }]);
      }
    }
  } else {
    warnings.push(`File lịch trả hàng không có sheet "Tháng ${m}" – bỏ qua lịch trả dự kiến.`);
  }

  // 2) Hàng key
  const keySheet = wb.worksheets.find((ws) => /hàng\s*key/i.test(ws.name));
  if (keySheet) {
    const h = findHeader(keySheet, [/^Mã$/i]);
    if (h) {
      for (let r = h.row + 1; r <= keySheet.rowCount; r++) {
        const code = normCode(getCell(keySheet, r, h.cols[0]));
        if (code) keyCodes.add(code);
      }
    }
  }

  // 3) Dữ liệu MES: phiếu hoàn thành
  for (const ws of wb.worksheets) {
    const h = findHeader(ws, [/^Ngày thống kê$/i, /^Mã thương mại$/i, /^SL OK$/i], 3);
    if (!h) continue;
    const [cDate, cCode, cQty] = h.cols;
    const agg = new Map<string, number>();
    for (let r = h.row + 1; r <= ws.rowCount; r++) {
      const date = parseDate(getCell(ws, r, cDate), y);
      const code = normCode(getCell(ws, r, cCode));
      const qty = int(getCell(ws, r, cQty));
      if (!date || !code || !qty || !date.startsWith(monthId)) continue;
      const k = `${code}|${date}`;
      agg.set(k, (agg.get(k) ?? 0) + qty);
    }
    for (const [k, qty] of agg) {
      const [productCode, date] = k.split('|');
      mes.push({ productCode, date, qty });
    }
    break;
  }

  return { sheet: sheetName, schedule, keyCodes, mes, warnings };
}
