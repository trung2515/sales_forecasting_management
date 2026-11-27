import ExcelJS from 'exceljs';
import type { ImportPreview } from '../../shared/types';
import { prisma } from '../db';
import { parseDelivery } from './parse-delivery';
import { parseSupply } from './parse-supply';

async function loadWorkbook(buf: Buffer) {
  const wb = new ExcelJS.Workbook();
  // ExcelJS nhận ArrayBuffer/Buffer
  await wb.xlsx.load(buf as unknown as ArrayBuffer);
  return wb;
}

export async function buildPreview(opts: {
  monthId: string;
  supply: { name: string; buffer: Buffer };
  delivery?: { name: string; buffer: Buffer };
  supplySheet?: string;
}): Promise<ImportPreview & { supplySheets: string[] }> {
  const supplyWb = await loadWorkbook(opts.supply.buffer);
  const sup = parseSupply(supplyWb, opts.monthId, opts.supplySheet);
  const warnings = [...sup.warnings];
  let mes: ImportPreview['mesDeliveries'] = [];
  let deliverySheet: string | null = null;

  if (opts.delivery) {
    const dWb = await loadWorkbook(opts.delivery.buffer);
    const del = parseDelivery(dWb, opts.monthId);
    warnings.push(...del.warnings);
    deliverySheet = del.sheet;
    const codes = new Set(sup.rows.map((r) => r.productCode));
    for (const row of sup.rows) {
      const s = del.schedule.get(row.productCode);
      if (s) {
        row.factoryReturnQty = s.qty;
        row.factoryReturnDate = s.date;
        row.channel = s.channel;
      }
      row.isKey = del.keyCodes.has(row.productCode);
    }
    const notInPlan = [...del.schedule.keys()].filter((c) => !codes.has(c));
    if (notInPlan.length) {
      warnings.push(`${notInPlan.length} mã có trong lịch trả hàng nhưng không có trong file rà soát: ${notInPlan.slice(0, 10).join(', ')}${notInPlan.length > 10 ? '…' : ''}`);
    }
    mes = del.mes.filter((d) => codes.has(d.productCode));
  }

  // So với danh mục đã có: đánh dấu mã mới
  const known = new Set((await prisma.product.findMany({ select: { code: true } })).map((p) => p.code));
  if (known.size) {
    for (const r of sup.rows) if (!known.has(r.productCode)) r.issues.push('Mã mới (chưa có trong danh mục)');
  }

  return {
    monthId: opts.monthId,
    supplySheet: sup.sheet,
    supplySheets: sup.sheets,
    supplyColumns: sup.columns,
    deliverySheet,
    rows: sup.rows,
    warnings,
    mesDeliveries: mes,
    fileNames: [opts.supply.name, opts.delivery?.name].filter(Boolean) as string[],
  };
}

/** Lưu kế hoạch tháng. Import lại cùng tháng: cập nhật kế hoạch, GIỮ NGUYÊN số liệu đã nhập hằng ngày. */
export async function commitPreview(p: ImportPreview, opts: { applyMes: boolean }) {
  const monthId = p.monthId;
  await prisma.month.upsert({ where: { id: monthId }, create: { id: monthId }, update: {} });

  let created = 0;
  let updated = 0;
  let mesApplied = 0;
  await prisma.$transaction(
    async (tx) => {
      for (const [i, r] of p.rows.entries()) {
        await tx.product.upsert({
          where: { code: r.productCode },
          create: { code: r.productCode, name: r.productName, isKey: r.isKey, channel: r.channel },
          update: { name: r.productName, isKey: r.isKey, ...(r.channel ? { channel: r.channel } : {}) },
        });
        const data = {
          customerCode: r.customerCode,
          price: r.price,
          openingStock: r.openingStock,
          fcInternal: r.fcInternal,
          fcCustomer: r.fcCustomer,
          factoryReturnQty: r.factoryReturnQty,
          factoryReturnDate: r.factoryReturnDate,
          sortOrder: i,
        };
        const existing = await tx.planRow.findUnique({
          where: { monthId_customer_productCode: { monthId, customer: r.customer, productCode: r.productCode } },
        });
        let id: number;
        if (existing) {
          await tx.planRow.update({ where: { id: existing.id }, data });
          await tx.productionBatch.deleteMany({ where: { planRowId: existing.id } });
          id = existing.id;
          updated++;
        } else {
          const row = await tx.planRow.create({ data: { monthId, customer: r.customer, productCode: r.productCode, ...data } });
          id = row.id;
          created++;
        }
        if (r.batches.length) {
          await tx.productionBatch.createMany({
            data: r.batches.map((b) => ({ planRowId: id, qty: b.qty, date: b.date, note: b.note ?? null })),
          });
        }
      }

      if (opts.applyMes && p.mesDeliveries.length) {
        // Chỉ điền khi mã thuộc đúng 1 dòng kế hoạch (tránh chia sai giữa các khách)
        const rows = await tx.planRow.findMany({ where: { monthId }, select: { id: true, productCode: true } });
        const byCode = new Map<string, number[]>();
        for (const r of rows) byCode.set(r.productCode, [...(byCode.get(r.productCode) ?? []), r.id]);
        for (const d of p.mesDeliveries) {
          const ids = byCode.get(d.productCode);
          if (!ids || ids.length !== 1) continue;
          await tx.dailyEntry.upsert({
            where: { planRowId_date: { planRowId: ids[0], date: d.date } },
            create: { planRowId: ids[0], date: d.date, delivered: d.qty },
            update: { delivered: d.qty },
          });
          mesApplied++;
        }
      }
    },
    { timeout: 120_000 },
  );

  const summary = { created, updated, mesApplied, rows: p.rows.length, warnings: p.warnings };
  await prisma.importBatch.create({
    data: { monthId, fileNames: p.fileNames.join(' | '), summary: JSON.stringify(summary) },
  });
  return summary;
}
