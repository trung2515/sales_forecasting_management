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
  schedule: Map<string, { qty: number; date: string | null; channel: string | null; row: number; note?: string }[]>;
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
    // Mẫu mới: 1 hoặc nhiều sheet (Tháng 12.26, T1.27, T2.27, Hàng nhập khẩu…), mỗi sheet có
    //   Mã hàng | … | Số lượng (KH) | Ngày SX/dự kiến trả/về | (Lịch cập nhật …)
    // Đọc tất cả các sheet có đủ cột, chỉ lấy các dòng có ngày thuộc tháng đang import.
    const used: string[] = [];
    let outside = 0;
    for (const ws of wb.worksheets) {
      const h = findHeader(ws, [/^Mã (hàng|thương mại)/i, /^Số lượng/i, /^Ngày (dự kiến|SX|về|trả)/i]);
      if (!h) continue;
      const [cCode, cQty, cDate] = h.cols;
      // Cột "Lịch cập nhật …": lấy ngày cập nhật mới nhất (cột ngoài cùng bên phải có giá trị)
      const upd: number[] = [];
      ws.getRow(h.row).eachCell((_cell, c) => {
        if (/^Lịch cập nhật/i.test(normHeader(getCell(ws, h.row, c)))) upd.push(c);
      });
      let taken = 0;
      for (let r = h.row + 1; r <= ws.rowCount; r++) {
        const code = normCode(getCell(ws, r, cCode));
        const qty = int(getCell(ws, r, cQty));
        if (!code || qty <= 0) continue;
        const planned = parseDate(getCell(ws, r, cDate), y);
        let date = planned;
        let note = `${ws.name} – dòng ${r}`;
        for (const c of upd) {
          const d = parseDate(getCell(ws, r, c), y);
          if (d) {
            date = d;
            note = `Dời lịch: ${planned ? planned.split('-').reverse().join('/') : '?'} → ${d.split('-').reverse().join('/')} (${ws.name}, dòng ${r})`;
          }
        }
        if (!date || !date.startsWith(monthId)) {
          outside++;
          continue;
        }
        schedule.set(code, [...(schedule.get(code) ?? []), { qty, date, channel: null, row: r, note }]);
        taken++;
      }
      if (taken) used.push(`${ws.name} (${taken} dòng)`);
    }
    sheetName = used.length ? used.join(', ') : null;
    if (!used.length) warnings.push(`File lịch trả hàng không có dòng nào có ngày trong tháng ${m}/${y} (cần cột Mã hàng, Số lượng, Ngày SX/dự kiến trả).`);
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
