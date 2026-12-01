import ExcelJS from 'exceljs';
import { ALERT_LABEL, computeRow, LEVEL_LABEL, monthLabel, sumTotals, workingDays, type Totals } from '../shared/calc';
import type { EntryDTO, Level, PlanRowDTO, RowMetrics } from '../shared/types';
import { loadBoard } from './board';

// ---------------------------------------------------------------------------
// Bảng màu & kiểu dùng chung
// ---------------------------------------------------------------------------
const C = {
  navy: 'FF1F3864',
  blue: 'FF2E75B6',
  text: 'FF262626',
  muted: 'FF7F7F7F',
  border: 'FFD9D9D9',
  zebra: 'FFF7F9FC',
  totalBg: 'FFDDEBF7',
  group: {
    info: 'FF44546A',
    plan: 'FF2E75B6',
    actual: 'FF548235',
    stock: 'FFBF8F00',
    eval: 'FF7030A0',
  },
  level: {
    red: { bg: 'FFFFC7CE', fg: 'FF9C0006' },
    yellow: { bg: 'FFFFEB9C', fg: 'FF9C5700' },
    green: { bg: 'FFC6EFCE', fg: 'FF006100' },
    gray: { bg: 'FFEDEDED', fg: 'FF595959' },
  } as Record<Level, { bg: string; fg: string }>,
};

const FONT = 'Calibri';
const NUM = '#,##0;[Red]-#,##0;"–"';
const PCT = '0.0%;[Red]-0.0%;"–"';
const MONEY = '#,##0;[Red]-#,##0;"–"';
const DATE = 'dd/mm/yyyy';

const thin = { style: 'thin' as const, color: { argb: C.border } };
const allBorders: Partial<ExcelJS.Borders> = { top: thin, left: thin, bottom: thin, right: thin };

const solid = (argb: string): ExcelJS.Fill => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });

function toDate(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function levelOf(projectedPct: number | null, red: number, yellow: number): Level {
  if (projectedPct == null) return 'gray';
  return projectedPct < red ? 'red' : projectedPct < yellow ? 'yellow' : 'green';
}

function paintLevel(cell: ExcelJS.Cell, level: Level) {
  cell.fill = solid(C.level[level].bg);
  cell.font = { name: FONT, size: 10, bold: true, color: { argb: C.level[level].fg } };
  cell.alignment = { horizontal: 'center', vertical: 'middle' };
}

function setupSheet(ws: ExcelJS.Worksheet, title: string) {
  ws.properties.defaultRowHeight = 18;
  ws.pageSetup = {
    paperSize: 9, // A4
    orientation: 'landscape',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    margins: { left: 0.4, right: 0.4, top: 0.6, bottom: 0.6, header: 0.3, footer: 0.3 },
  };
  ws.headerFooter.oddFooter = `&L&8${title}&R&8Trang &P / &N`;
}

/** Tiêu đề lớn + dòng phụ, chiếm 2 dòng đầu */
function writeTitle(ws: ExcelJS.Worksheet, lastCol: number, title: string, subtitle: string) {
  ws.mergeCells(1, 1, 1, lastCol);
  const t = ws.getCell(1, 1);
  t.value = title;
  t.font = { name: FONT, size: 16, bold: true, color: { argb: C.navy } };
  t.alignment = { vertical: 'middle' };
  ws.getRow(1).height = 28;

  ws.mergeCells(2, 1, 2, lastCol);
  const s = ws.getCell(2, 1);
  s.value = subtitle;
  s.font = { name: FONT, size: 10, italic: true, color: { argb: C.muted } };
  ws.getRow(2).height = 18;
}

function headerCell(cell: ExcelJS.Cell, text: string, bg: string) {
  cell.value = text;
  cell.fill = solid(bg);
  cell.font = { name: FONT, size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
  cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  cell.border = { top: thin, left: { style: 'thin', color: { argb: 'FFFFFFFF' } }, bottom: thin, right: { style: 'thin', color: { argb: 'FFFFFFFF' } } };
}

function bodyRowStyle(row: ExcelJS.Row, firstCol: number, lastCol: number, zebra: boolean) {
  row.height = 18;
  for (let c = firstCol; c <= lastCol; c++) {
    const cell = row.getCell(c);
    cell.border = allBorders;
    cell.font = { name: FONT, size: 10, color: { argb: C.text }, ...(cell.font ?? {}) };
    cell.alignment = { vertical: 'middle', ...(cell.alignment ?? {}) };
    if (zebra && !cell.fill) cell.fill = solid(C.zebra);
  }
}

// ---------------------------------------------------------------------------
// Sheet 1: Tổng quan
// ---------------------------------------------------------------------------
function sheetOverview(
  wb: ExcelJS.Workbook,
  ctx: { monthId: string; asOf: string; total: Totals; timePct: number; byCustomer: { customer: string; t: Totals }[]; red: number; yellow: number; s: { kpiRedBelow: number; kpiYellowBelow: number }; wd: { total: number; elapsed: number } },
) {
  const ws = wb.addWorksheet('Tổng quan', { views: [{ showGridLines: false }], properties: { tabColor: { argb: C.navy } } });
  setupSheet(ws, `Tổng quan KPI ${monthLabel(ctx.monthId)}`);
  const widths = [24, 16, 16, 12, 16, 12, 12, 10, 10];
  widths.forEach((w, i) => (ws.getColumn(i + 1).width = w));
  writeTitle(
    ws,
    widths.length,
    `BÁO CÁO THEO DÕI KPI BÁN HÀNG – ${monthLabel(ctx.monthId).toUpperCase()}`,
    `Số liệu tính đến ngày ${ctx.asOf.split('-').reverse().join('/')} · Xuất lúc ${new Date().toLocaleString('vi-VN')}`,
  );

  // Khối chỉ số chính: 4 thẻ
  const t = ctx.total;
  const cards: { label: string; value: number | null; fmt: string; sub: string; level?: Level }[] = [
    { label: '% ĐẠT (SỐ LƯỢNG)', value: t.pct, fmt: PCT, sub: `${t.sellIn.toLocaleString('vi-VN')} / ${t.fcInternal.toLocaleString('vi-VN')} FC nội bộ` },
    { label: 'DỰ BÁO CUỐI THÁNG (SL)', value: t.projectedPct, fmt: PCT, sub: `${Math.round(t.projected).toLocaleString('vi-VN')} sản phẩm`, level: levelOf(t.projectedPct, ctx.s.kpiRedBelow, ctx.s.kpiYellowBelow) },
    { label: '% ĐẠT (GIÁ TRỊ)', value: t.pctValue, fmt: PCT, sub: `${Math.round(t.sellInValue).toLocaleString('vi-VN')} đ` },
    { label: 'TIẾN ĐỘ THỜI GIAN', value: ctx.timePct, fmt: PCT, sub: `${ctx.wd.elapsed}/${ctx.wd.total} ngày làm việc` },
  ];
  // Mỗi thẻ chiếm 2 cột (A-B, C-D, E-F, G-H) ở dòng 4-6
  cards.forEach((card, i) => {
    const c1 = 1 + i * 2;
    const c2 = c1 + 1;
    ws.mergeCells(4, c1, 4, c2);
    ws.mergeCells(5, c1, 5, c2);
    ws.mergeCells(6, c1, 6, c2);
    const lab = ws.getCell(4, c1);
    lab.value = card.label;
    lab.font = { name: FONT, size: 9, bold: true, color: { argb: C.muted } };
    const val = ws.getCell(5, c1);
    val.value = card.value;
    val.numFmt = card.fmt;
    val.font = { name: FONT, size: 22, bold: true, color: { argb: card.level ? C.level[card.level].fg : C.navy } };
    const sub = ws.getCell(6, c1);
    sub.value = card.sub;
    sub.font = { name: FONT, size: 9, color: { argb: C.muted } };
    for (let r = 4; r <= 6; r++) {
      for (let c = c1; c <= c2; c++) {
        const cell = ws.getCell(r, c);
        cell.fill = solid(card.level ? C.level[card.level].bg : 'FFF2F2F2');
        cell.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
        cell.border = {
          top: r === 4 ? { style: 'medium', color: { argb: C.blue } } : undefined,
          left: c === c1 ? thin : undefined,
          right: c === c2 ? thin : undefined,
          bottom: r === 6 ? thin : undefined,
        };
      }
    }
  });
  ws.getRow(5).height = 34;

  // Tóm tắt nhanh
  const note = ws.getCell(8, 1);
  ws.mergeCells(8, 1, 8, widths.length);
  note.value = `Tổng ${t.rows} mã · ${ctx.red} mã không đạt (đỏ) · ${ctx.yellow} mã cần chú ý (vàng) · Dự báo giá trị cuối tháng: ${Math.round(t.projectedValue).toLocaleString('vi-VN')} đ / FC ${Math.round(t.fcInternalValue).toLocaleString('vi-VN')} đ`;
  note.font = { name: FONT, size: 10, color: { argb: C.text } };

  // Bảng theo khách hàng
  const hr = 10;
  const sec = ws.getCell(hr, 1);
  sec.value = 'KẾT QUẢ THEO KHÁCH HÀNG';
  sec.font = { name: FONT, size: 11, bold: true, color: { argb: C.navy } };
  const heads = ['Khách hàng', 'FC nội bộ (SL)', 'Sell-in (SL)', '% đạt', 'Dự báo (SL)', '% dự báo', '% đạt GT', 'Mã đỏ', 'Mã vàng'];
  heads.forEach((h, i) => headerCell(ws.getCell(hr + 1, i + 1), h, C.navy));
  ws.getRow(hr + 1).height = 30;

  let r = hr + 2;
  ctx.byCustomer.forEach(({ customer, t: ct }, i) => {
    const row = ws.getRow(r);
    row.values = [customer, ct.fcInternal, ct.sellIn, ct.pct, Math.round(ct.projected), ct.projectedPct, ct.pctValue, ct.red || null, ct.yellow || null];
    [2, 3, 5, 8, 9].forEach((c) => (row.getCell(c).numFmt = NUM));
    [4, 6, 7].forEach((c) => (row.getCell(c).numFmt = PCT));
    bodyRowStyle(row, 1, heads.length, i % 2 === 1);
    paintLevel(row.getCell(6), levelOf(ct.projectedPct, ctx.s.kpiRedBelow, ctx.s.kpiYellowBelow));
    row.getCell(6).numFmt = PCT;
    if (ct.red) row.getCell(8).font = { name: FONT, size: 10, bold: true, color: { argb: C.level.red.fg } };
    if (ct.yellow) row.getCell(9).font = { name: FONT, size: 10, bold: true, color: { argb: C.level.yellow.fg } };
    row.getCell(1).font = { name: FONT, size: 10, bold: true, color: { argb: C.text } };
    r++;
  });
  const tot = ws.getRow(r);
  tot.values = ['TỔNG CỘNG', t.fcInternal, t.sellIn, t.pct, Math.round(t.projected), t.projectedPct, t.pctValue, ctx.red || null, ctx.yellow || null];
  [2, 3, 5, 8, 9].forEach((c) => (tot.getCell(c).numFmt = NUM));
  [4, 6, 7].forEach((c) => (tot.getCell(c).numFmt = PCT));
  for (let c = 1; c <= heads.length; c++) {
    const cell = tot.getCell(c);
    cell.fill = solid(C.totalBg);
    cell.font = { name: FONT, size: 10, bold: true, color: { argb: C.navy } };
    cell.border = { top: { style: 'medium', color: { argb: C.navy } }, bottom: { style: 'medium', color: { argb: C.navy } }, left: thin, right: thin };
    cell.alignment = { vertical: 'middle' };
  }
  tot.height = 20;

  // Chú thích
  r += 2;
  const legend = ws.getCell(r, 1);
  legend.value = 'Chú thích trạng thái (theo % dự báo cuối tháng so với FC nội bộ):';
  legend.font = { name: FONT, size: 9, italic: true, color: { argb: C.muted } };
  r++;
  const items: [Level, string][] = [
    ['green', `Đạt: ≥ ${(ctx.s.kpiYellowBelow * 100).toFixed(0)}%`],
    ['yellow', `Cần chú ý: ${(ctx.s.kpiRedBelow * 100).toFixed(0)}% – ${(ctx.s.kpiYellowBelow * 100).toFixed(0)}%`],
    ['red', `Không đạt: < ${(ctx.s.kpiRedBelow * 100).toFixed(0)}%`],
    ['gray', 'Chưa đủ dữ liệu'],
  ];
  items.forEach(([lv, text], i) => {
    const cell = ws.getCell(r, 1 + i * 2);
    ws.mergeCells(r, 1 + i * 2, r, 2 + i * 2);
    cell.value = text;
    paintLevel(cell, lv);
    cell.font = { name: FONT, size: 9, bold: true, color: { argb: C.level[lv].fg } };
  });
}

// ---------------------------------------------------------------------------
// Sheet 2: Chi tiết KPI
// ---------------------------------------------------------------------------
interface Col {
  key: string;
  header: string;
  width: number;
  group: keyof typeof C.group;
  fmt?: string;
  align?: 'left' | 'center' | 'right';
  value: (row: PlanRowDTO, m: RowMetrics) => ExcelJS.CellValue;
  /** Cột cộng tổng ở dòng TỔNG (dùng SUBTOTAL để khi lọc vẫn đúng) */
  sum?: boolean;
}

const GROUP_LABEL: Record<keyof typeof C.group, string> = {
  info: 'THÔNG TIN MÃ HÀNG',
  plan: 'KẾ HOẠCH THÁNG',
  actual: 'THỰC HIỆN LŨY KẾ',
  stock: 'TỒN KHO',
  eval: 'ĐÁNH GIÁ',
};

function detailColumns(): Col[] {
  return [
    { key: 'stt', header: 'STT', width: 5, group: 'info', align: 'center', value: () => null },
    { key: 'cust', header: 'Khách hàng', width: 14, group: 'info', value: (r) => r.customer },
    { key: 'code', header: 'Mã hàng', width: 14, group: 'info', value: (r) => r.productCode },
    { key: 'name', header: 'Tên hàng', width: 46, group: 'info', value: (r) => r.productName },
    { key: 'key', header: 'Hàng key', width: 7, group: 'info', align: 'center', value: (r) => (r.isKey ? '★' : null) },
    { key: 'price', header: 'Giá HĐ (chưa VAT)', width: 12, group: 'plan', fmt: MONEY, value: (r) => r.price || null },
    { key: 'open', header: 'Tồn đầu kỳ', width: 11, group: 'plan', fmt: NUM, sum: true, value: (r) => r.openingStock },
    { key: 'fcKH', header: 'FC khách hàng', width: 11, group: 'plan', fmt: NUM, sum: true, value: (r) => r.fcCustomer },
    { key: 'fcIn', header: 'FC nội bộ', width: 11, group: 'plan', fmt: NUM, sum: true, value: (r) => r.fcInternal },
    { key: 'fcVal', header: 'FC nội bộ (giá trị)', width: 15, group: 'plan', fmt: MONEY, sum: true, value: (_r, m) => Math.round(m.fcInternalValue) },
    { key: 'sx', header: 'Lịch SX', width: 11, group: 'plan', fmt: NUM, sum: true, value: (_r, m) => m.plannedProduction },
    { key: 'del', header: 'Trả hàng TT', width: 11, group: 'actual', fmt: NUM, sum: true, value: (_r, m) => m.deliveredMTD },
    { key: 'sell', header: 'Sell-in', width: 11, group: 'actual', fmt: NUM, sum: true, value: (_r, m) => m.sellInMTD },
    { key: 'sellVal', header: 'Sell-in (giá trị)', width: 15, group: 'actual', fmt: MONEY, sum: true, value: (_r, m) => Math.round(m.sellInValueMTD) },
    { key: 'pct', header: '% đạt FC tháng', width: 9, group: 'actual', fmt: PCT, value: (_r, m) => m.pct },
    { key: 'cumPct', header: 'Tiến độ lũy kế', width: 10, group: 'actual', fmt: PCT, value: (_r, m) => m.cumPct },
    { key: 'dayPct', header: 'Hôm nay / chỉ tiêu ngày', width: 11, group: 'actual', fmt: PCT, value: (_r, m) => m.dayPct },
    { key: 'proj', header: 'Dự báo cuối tháng', width: 12, group: 'actual', fmt: NUM, sum: true, value: (_r, m) => Math.round(m.projected) },
    { key: 'projPct', header: '% dự báo', width: 9, group: 'actual', fmt: PCT, value: (_r, m) => m.projectedPct },
    { key: 'cur', header: 'Tồn hiện tại', width: 11, group: 'stock', fmt: NUM, sum: true, value: (_r, m) => m.currentStock },
    { key: 'book', header: 'Tồn sổ sách', width: 11, group: 'stock', fmt: NUM, sum: true, value: (_r, m) => m.bookStock },
    { key: 'diff', header: 'Lệch kho', width: 9, group: 'stock', fmt: NUM, sum: true, value: (_r, m) => m.lastCount?.diff ?? null },
    { key: 'cover', header: 'Đủ bán (ngày)', width: 9, group: 'stock', fmt: '0.0;-0.0;"–"', value: (_r, m) => (m.daysOfCover != null ? Number(m.daysOfCover.toFixed(1)) : null) },
    { key: 'gap', header: 'Thừa/thiếu so với FC', width: 12, group: 'stock', fmt: NUM, sum: true, value: (_r, m) => Math.round(m.supplyGap) },
    { key: 'level', header: 'Trạng thái', width: 13, group: 'eval', align: 'center', value: (_r, m) => LEVEL_LABEL[m.level] },
    { key: 'alerts', header: 'Cảnh báo', width: 60, group: 'eval', value: (_r, m) => m.alerts.map((a) => `• ${ALERT_LABEL[a.type]}: ${a.message}`).join('\n') || null },
  ];
}

function sheetDetail(wb: ExcelJS.Workbook, monthId: string, asOf: string, items: { row: PlanRowDTO; m: RowMetrics }[]) {
  const cols = detailColumns();
  const ws = wb.addWorksheet('Chi tiết KPI', { properties: { tabColor: { argb: C.blue } } });
  setupSheet(ws, `Chi tiết KPI ${monthLabel(monthId)}`);
  cols.forEach((c, i) => (ws.getColumn(i + 1).width = c.width));
  writeTitle(ws, cols.length, `CHI TIẾT KPI THEO MÃ HÀNG – ${monthLabel(monthId).toUpperCase()}`, `Tính đến ngày ${asOf.split('-').reverse().join('/')} · Lũy kế từ đầu tháng`);

  // Dòng nhóm (4) + dòng tiêu đề (5)
  const gRow = 4;
  const hRow = 5;
  let start = 1;
  for (let i = 1; i <= cols.length; i++) {
    const g = cols[i - 1].group;
    if (i === cols.length || cols[i].group !== g) {
      if (i > start) ws.mergeCells(gRow, start, gRow, i);
      headerCell(ws.getCell(gRow, start), GROUP_LABEL[g], C.group[g]);
      start = i + 1;
    }
  }
  cols.forEach((c, i) => headerCell(ws.getCell(hRow, i + 1), c.header, C.group[c.group]));
  ws.getRow(gRow).height = 20;
  ws.getRow(hRow).height = 32;

  // Dòng TỔNG ngay dưới tiêu đề (luôn nhìn thấy khi cuộn)
  const totRow = 6;
  const first = 7;
  const last = first + items.length - 1;
  const tr = ws.getRow(totRow);
  cols.forEach((c, i) => {
    const cell = tr.getCell(i + 1);
    const L = ws.getColumn(i + 1).letter;
    if (c.key === 'name') cell.value = `TỔNG (${items.length} mã – tự tính lại khi lọc)`;
    else if (c.sum && items.length) cell.value = { formula: `SUBTOTAL(9,${L}${first}:${L}${last})` };
    else if (c.key === 'pct' && items.length) {
      const S = ws.getColumn(cols.findIndex((x) => x.key === 'sell') + 1).letter;
      const F = ws.getColumn(cols.findIndex((x) => x.key === 'fcIn') + 1).letter;
      cell.value = { formula: `IFERROR(${S}${totRow}/${F}${totRow},0)` };
    } else if (c.key === 'projPct' && items.length) {
      const P = ws.getColumn(cols.findIndex((x) => x.key === 'proj') + 1).letter;
      const F = ws.getColumn(cols.findIndex((x) => x.key === 'fcIn') + 1).letter;
      cell.value = { formula: `IFERROR(${P}${totRow}/${F}${totRow},0)` };
    }
    if (c.fmt) cell.numFmt = c.fmt;
    cell.fill = solid(C.totalBg);
    cell.font = { name: FONT, size: 10, bold: true, color: { argb: C.navy } };
    cell.border = { top: thin, left: thin, right: thin, bottom: { style: 'medium', color: { argb: C.navy } } };
    cell.alignment = { vertical: 'middle', horizontal: c.align ?? (c.fmt ? 'right' : 'left') };
  });
  tr.height = 20;

  // Dữ liệu
  items.forEach(({ row, m }, idx) => {
    const r = ws.getRow(first + idx);
    cols.forEach((c, i) => {
      const cell = r.getCell(i + 1);
      cell.value = c.key === 'stt' ? idx + 1 : c.value(row, m);
      if (c.fmt) cell.numFmt = c.fmt;
      cell.alignment = { vertical: 'top', horizontal: c.align ?? (c.fmt ? 'right' : 'left'), wrapText: c.key === 'alerts' || c.key === 'name' };
    });
    bodyRowStyle(r, 1, cols.length, idx % 2 === 1);
    // Tô màu trạng thái & % dự báo
    const lvCell = r.getCell(cols.findIndex((c) => c.key === 'level') + 1);
    paintLevel(lvCell, m.level);
    const ppCell = r.getCell(cols.findIndex((c) => c.key === 'projPct') + 1);
    if (m.projectedPct != null && m.level !== 'gray') {
      ppCell.font = { name: FONT, size: 10, bold: true, color: { argb: C.level[m.level === 'green' ? 'green' : m.level].fg } };
    }
    if (row.isKey) r.getCell(cols.findIndex((c) => c.key === 'key') + 1).font = { name: FONT, size: 11, color: { argb: 'FF7030A0' } };
    if (m.currentStock <= 0) r.getCell(cols.findIndex((c) => c.key === 'cur') + 1).font = { name: FONT, size: 10, bold: true, color: { argb: C.level.red.fg } };
    const lines = m.alerts.length;
    r.height = Math.max(18, Math.min(lines, 4) * 14 + 4, row.productName.length > 52 ? 30 : 18);
  });

  ws.views = [{ state: 'frozen', xSplit: 4, ySplit: totRow, topLeftCell: 'E7', activeCell: 'E7', showGridLines: false }];
  ws.autoFilter = { from: { row: hRow, column: 1 }, to: { row: hRow, column: cols.length } };
  ws.pageSetup.printTitlesRow = `${gRow}:${hRow}`;
}

// ---------------------------------------------------------------------------
// Sheet 3: Cảnh báo
// ---------------------------------------------------------------------------
function sheetAlerts(wb: ExcelJS.Workbook, monthId: string, items: { row: PlanRowDTO; m: RowMetrics }[]) {
  const ws = wb.addWorksheet('Cảnh báo', { properties: { tabColor: { argb: 'FFC00000' } } });
  setupSheet(ws, `Cảnh báo ${monthLabel(monthId)}`);
  const heads = ['STT', 'Mức', 'Loại cảnh báo', 'Khách hàng', 'Mã hàng', 'Tên hàng', 'Nội dung', 'FC nội bộ', '% dự báo'];
  const widths = [5, 10, 20, 14, 14, 42, 70, 11, 10];
  widths.forEach((w, i) => (ws.getColumn(i + 1).width = w));
  const list = items
    .flatMap(({ row, m }) => m.alerts.map((a) => ({ row, m, a })))
    .sort((x, y) => (x.a.level === y.a.level ? y.m.fcInternalValue - x.m.fcInternalValue : x.a.level === 'red' ? -1 : 1));
  writeTitle(ws, heads.length, `DANH SÁCH CẢNH BÁO – ${monthLabel(monthId).toUpperCase()}`, `${list.length} cảnh báo · sắp xếp theo mức độ, sau đó theo giá trị FC`);
  heads.forEach((h, i) => headerCell(ws.getCell(4, i + 1), h, 'FFC00000'));
  ws.getRow(4).height = 24;
  if (!list.length) {
    ws.mergeCells(5, 1, 5, heads.length);
    ws.getCell(5, 1).value = 'Không có cảnh báo.';
    ws.getCell(5, 1).font = { name: FONT, size: 10, italic: true, color: { argb: C.muted } };
  }
  list.forEach(({ row, m, a }, i) => {
    const r = ws.getRow(5 + i);
    r.values = [i + 1, a.level === 'red' ? 'Đỏ' : 'Vàng', ALERT_LABEL[a.type], row.customer, row.productCode, row.productName, a.message, row.fcInternal, m.projectedPct];
    r.getCell(8).numFmt = NUM;
    r.getCell(9).numFmt = PCT;
    r.getCell(1).alignment = { horizontal: 'center' };
    r.getCell(7).alignment = { wrapText: true, vertical: 'middle' };
    bodyRowStyle(r, 1, heads.length, i % 2 === 1);
    paintLevel(r.getCell(2), a.level);
  });
  ws.views = [{ state: 'frozen', ySplit: 4, showGridLines: false }];
  ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: heads.length } };
  ws.pageSetup.printTitlesRow = '4:4';
}

// ---------------------------------------------------------------------------
// Sheet 4: Nhập hằng ngày
// ---------------------------------------------------------------------------
function sheetDaily(wb: ExcelJS.Workbook, monthId: string, asOf: string, rows: PlanRowDTO[], entries: EntryDTO[]) {
  const ws = wb.addWorksheet('Nhập hằng ngày', { properties: { tabColor: { argb: C.group.actual } } });
  setupSheet(ws, `Số liệu nhập hằng ngày ${monthLabel(monthId)}`);
  const heads = ['Ngày', 'Khách hàng', 'Mã hàng', 'Tên hàng', 'Sell-in', 'Tồn MB', 'Tồn MN', 'Tổng tồn', 'Trả hàng TT', 'Ghi chú'];
  const widths = [12, 14, 14, 46, 11, 11, 11, 11, 11, 40];
  widths.forEach((w, i) => (ws.getColumn(i + 1).width = w));
  const byId = new Map(rows.map((r) => [r.id, r]));
  const list = entries
    .filter((e) => e.date <= asOf && byId.has(e.planRowId))
    .sort((a, b) => a.date.localeCompare(b.date) || byId.get(a.planRowId)!.productCode.localeCompare(byId.get(b.planRowId)!.productCode));
  writeTitle(ws, heads.length, `SỐ LIỆU NHẬP HẰNG NGÀY – ${monthLabel(monthId).toUpperCase()}`, `${list.length} dòng, đến ngày ${asOf.split('-').reverse().join('/')}`);
  heads.forEach((h, i) => headerCell(ws.getCell(4, i + 1), h, C.group.actual));
  ws.getRow(4).height = 24;
  let prevDate = '';
  let band = false;
  list.forEach((e, i) => {
    const p = byId.get(e.planRowId)!;
    if (e.date !== prevDate) {
      band = !band;
      prevDate = e.date;
    }
    const r = ws.getRow(5 + i);
    r.values = [toDate(e.date), p.customer, p.productCode, p.productName, e.sellIn, e.stockNorth ?? null, e.stockSouth ?? null, e.stockActual, e.delivered, e.note ?? null];
    r.getCell(1).numFmt = DATE;
    r.getCell(1).alignment = { horizontal: 'center' };
    [5, 6, 7, 8, 9].forEach((c) => (r.getCell(c).numFmt = NUM));
    bodyRowStyle(r, 1, heads.length, !band);
  });
  ws.views = [{ state: 'frozen', ySplit: 4, showGridLines: false }];
  ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: heads.length } };
  ws.pageSetup.printTitlesRow = '4:4';
}

// ---------------------------------------------------------------------------
export async function exportBoard(monthId: string, asOf: string) {
  const board = await loadBoard(monthId);
  const s = board.settings;
  const items = board.rows.map((row) => ({ row, m: computeRow(row, board.entries, asOf, s) }));
  const total = sumTotals(items);
  const groups = new Map<string, typeof items>();
  for (const it of items) groups.set(it.row.customer, [...(groups.get(it.row.customer) ?? []), it]);
  const byCustomer = [...groups.entries()].map(([customer, list]) => ({ customer, t: sumTotals(list) })).sort((a, b) => b.t.fcInternalValue - a.t.fcInternalValue);
  const wd = workingDays(monthId, s);
  const elapsed = wd.filter((d) => d <= asOf).length;

  const wb = new ExcelJS.Workbook();
  wb.creator = 'Sales Forecasting Management';
  wb.created = new Date();
  wb.calcProperties.fullCalcOnLoad = true;

  sheetOverview(wb, {
    monthId,
    asOf,
    total,
    timePct: wd.length ? elapsed / wd.length : 0,
    byCustomer,
    red: total.red,
    yellow: total.yellow,
    s,
    wd: { total: wd.length, elapsed },
  });
  sheetDetail(wb, monthId, asOf, items);
  sheetAlerts(wb, monthId, items);
  sheetDaily(wb, monthId, asOf, board.rows, board.entries);

  return wb.xlsx.writeBuffer();
}
