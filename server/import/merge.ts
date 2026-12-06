import type { ImportPreviewRow } from '../../shared/types';
import type { DeliveryResult } from './parse-delivery';
import { baseCode } from './daily';

/** Gắn lịch trả hàng (file 1) vào các dòng kế hoạch (file 2). Trả về danh sách cảnh báo. */
export function mergeSchedule(rows: ImportPreviewRow[], del: DeliveryResult): string[] {
  const out: string[] = [];
  // Lịch SX lấy từ file Lịch trả hàng. Một mã có thể thuộc nhiều khách:
  // gán lịch cho dòng có FC nội bộ lớn nhất và ghi chú để kiểm tra.
  // So khớp theo mã gốc: FC có thể ghi 2353718E-DG, lịch trả hàng ghi 2353718E
  const rowsByCode = new Map<string, ImportPreviewRow[]>();
  for (const row of rows) {
    const k = baseCode(row.productCode);
    rowsByCode.set(k, [...(rowsByCode.get(k) ?? []), row]);
    row.isKey = del.keyCodes.has(row.productCode) || del.keyCodes.has(k);
  }
  const schedByBase = new Map<string, NonNullable<ReturnType<typeof del.schedule.get>>>();
  for (const [code, list] of del.schedule) {
    const k = baseCode(code);
    schedByBase.set(k, [...(schedByBase.get(k) ?? []), ...list]);
  }
  for (const [code, list] of rowsByCode) {
    const sched = schedByBase.get(code);
    if (!sched?.length) continue;
    const target = [...list].sort((a, b) => b.fcInternal - a.fcInternal)[0];
    target.batches = sched.map((s) => ({ qty: s.qty, date: s.date, note: s.note ?? `Lịch trả hàng dòng ${s.row}` }));
    target.factoryReturnQty = sched.reduce((t, s) => t + s.qty, 0);
    target.factoryReturnDate = sched.map((s) => s.date).filter(Boolean).sort()[0] ?? null;
    target.issues = target.issues.filter((i) => !/ngày SX|lịch SX/i.test(i));
    for (const r of list) r.channel = sched[0].channel;
    if (sched.some((s) => !s.date)) target.issues.push('Lịch trả hàng có đợt chưa có ngày dự kiến');
    if (list.length > 1) {
      target.issues.push(`Mã có ở ${list.length} khách (${list.map((r) => r.customer).join(', ')}), lịch SX gán cho ${target.customer}`);
    }
  }
  const noSchedule = rows.filter((r) => r.fcInternal > 0 && !r.batches.length).length;
  if (noSchedule) out.push(`${noSchedule} mã có FC nội bộ nhưng không có lịch trả hàng trong tháng.`);
  return out;
}
