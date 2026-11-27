import ExcelJS from 'exceljs';
import { ALERT_LABEL, computeRow, LEVEL_LABEL, monthLabel } from '../shared/calc';
import type { MonthBoardDTO, PlanRowDTO } from '../shared/types';
import { getSettings, prisma } from './db';

export async function loadBoard(monthId: string): Promise<MonthBoardDTO> {
  const [rows, settings] = await Promise.all([
    prisma.planRow.findMany({
      where: { monthId },
      include: { product: true, batches: { orderBy: [{ date: 'asc' }, { id: 'asc' }] } },
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
    }),
    getSettings(),
  ]);
  const entries = await prisma.dailyEntry.findMany({
    where: { planRowId: { in: rows.map((r) => r.id) } },
    orderBy: { date: 'asc' },
  });
  return {
    monthId,
    settings,
    rows: rows.map<PlanRowDTO>((r) => ({
      id: r.id,
      monthId: r.monthId,
      customer: r.customer,
      productCode: r.productCode,
      productName: r.product.name,
      isKey: r.product.isKey,
      channel: r.product.channel,
      customerCode: r.customerCode,
      price: r.price,
      openingStock: r.openingStock,
      fcInternal: r.fcInternal,
      fcCustomer: r.fcCustomer,
      factoryReturnQty: r.factoryReturnQty,
      factoryReturnDate: r.factoryReturnDate,
      note: r.note,
      batches: r.batches.map((b) => ({ id: b.id, qty: b.qty, date: b.date, note: b.note })),
    })),
    entries: entries.map((e) => ({
      planRowId: e.planRowId,
      date: e.date,
      delivered: e.delivered,
      sellIn: e.sellIn,
      stockActual: e.stockActual,
      note: e.note,
    })),
  };
}

export async function exportBoard(monthId: string, asOf: string) {
  const board = await loadBoard(monthId);
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Theo dõi KPI', { views: [{ state: 'frozen', xSplit: 4, ySplit: 2 }] });
  ws.addRow([`THEO DÕI KPI ${monthLabel(monthId).toUpperCase()} – tính đến ${asOf.split('-').reverse().join('/')}`]);
  ws.getRow(1).font = { bold: true, size: 14 };
  const header = [
    'Khách', 'Mã hàng', 'Tên hàng', 'Hàng key', 'Tồn đầu kỳ', 'FC KH', 'FC nội bộ', 'Lịch SX',
    'Trả thực tế', 'Sell-in lũy kế', '% đạt', '% thời gian', 'Dự báo cuối tháng', '% dự báo',
    'Tồn hiện tại', 'Tồn sổ sách', 'Lệch kho', 'Ngày đủ hàng', 'Giá trị sell-in', 'Trạng thái', 'Cảnh báo',
  ];
  const h = ws.addRow(header);
  h.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  h.eachCell((c) => {
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E78' } };
    c.alignment = { wrapText: true, vertical: 'middle', horizontal: 'center' };
  });
  const fill: Record<string, string> = { red: 'FFF8CBAD', yellow: 'FFFFE699', green: 'FFC6EFCE', gray: 'FFEDEDED' };
  for (const row of board.rows) {
    const m = computeRow(row, board.entries, asOf, board.settings);
    const r = ws.addRow([
      row.customer, row.productCode, row.productName, row.isKey ? 'Key' : '', row.openingStock, row.fcCustomer,
      row.fcInternal, m.plannedProduction, m.deliveredMTD, m.sellInMTD, m.pct, m.timePct, Math.round(m.projected),
      m.projectedPct, m.currentStock, m.bookStock, m.lastCount?.diff ?? null,
      m.daysOfCover != null ? Number(m.daysOfCover.toFixed(1)) : null, Math.round(m.sellInValueMTD),
      LEVEL_LABEL[m.level], m.alerts.map((a) => `[${ALERT_LABEL[a.type]}] ${a.message}`).join('\n'),
    ]);
    r.getCell(20).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fill[m.level] } };
    r.getCell(21).alignment = { wrapText: true };
  }
  const widths = [14, 14, 44, 8, 10, 10, 10, 10, 10, 12, 8, 9, 12, 9, 10, 10, 9, 9, 15, 14, 70];
  widths.forEach((w, i) => (ws.getColumn(i + 1).width = w));
  for (const c of [5, 6, 7, 8, 9, 10, 13, 15, 16, 17, 19]) ws.getColumn(c).numFmt = '#,##0';
  for (const c of [11, 12, 14]) ws.getColumn(c).numFmt = '0%';

  // Sheet nhật ký nhập liệu
  const log = wb.addWorksheet('Nhập hằng ngày');
  log.addRow(['Ngày', 'Khách', 'Mã hàng', 'Tên hàng', 'Trả thực tế', 'Sell-in', 'Tồn thực tế', 'Ghi chú']).font = { bold: true };
  const byId = new Map(board.rows.map((r) => [r.id, r]));
  for (const e of board.entries) {
    const r = byId.get(e.planRowId);
    if (!r) continue;
    log.addRow([e.date, r.customer, r.productCode, r.productName, e.delivered, e.sellIn, e.stockActual, e.note ?? '']);
  }
  [12, 14, 14, 44, 12, 10, 12, 30].forEach((w, i) => (log.getColumn(i + 1).width = w));

  return wb.xlsx.writeBuffer();
}
