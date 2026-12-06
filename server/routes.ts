import { Router, type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { todayISO } from '../shared/calc';
import type { ImportPreview } from '../shared/types';
import { loadBoard } from './board';
import { exportBoard } from './export';
import { getSettings, prisma, saveSettings } from './db';
import { buildPreview, commitPreview, loadWorkbook } from './import';
import { baseCode, codeVariants, matchCustomers, parseSellIn, parseStock } from './import/daily';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024 } });
const monthIdRe = /^\d{4}-\d{2}$/;
const dateRe = /^\d{4}-\d{2}-\d{2}$/;

type Handler = (req: Request, res: Response, next: NextFunction) => Promise<unknown>;
const wrap = (fn: Handler) => (req: Request, res: Response, next: NextFunction) => fn(req, res, next).catch(next);

/** multer đọc tên file UTF-8 thành latin1 -> sửa lại để giữ tiếng Việt */
const fixName = (n: string) => {
  try {
    return Buffer.from(n, 'latin1').toString('utf8');
  } catch {
    return n;
  }
};

export const api = Router();

// ---------- Tháng ----------
api.get(
  '/months',
  wrap(async (_req, res) => {
    const months = await prisma.month.findMany({
      orderBy: { id: 'desc' },
      include: { _count: { select: { planRows: true } }, imports: { orderBy: { createdAt: 'desc' }, take: 1 } },
    });
    res.json(
      months.map((m) => ({
        id: m.id,
        rows: m._count.planRows,
        lastImport: m.imports[0] ? { at: m.imports[0].createdAt, files: m.imports[0].fileNames } : null,
      })),
    );
  }),
);

api.delete(
  '/months/:id',
  wrap(async (req, res) => {
    await prisma.month.delete({ where: { id: req.params.id } });
    res.json({ ok: true });
  }),
);

api.get(
  '/months/:id/board',
  wrap(async (req, res) => {
    if (!monthIdRe.test(req.params.id)) return res.status(400).json({ error: 'Tháng không hợp lệ' });
    res.json(await loadBoard(req.params.id));
  }),
);

api.get(
  '/months/:id/export',
  wrap(async (req, res) => {
    const asOf = typeof req.query.asOf === 'string' && dateRe.test(req.query.asOf) ? req.query.asOf : todayISO();
    const buf = await exportBoard(req.params.id, asOf);
    const name = `theo-doi-kpi-${req.params.id}-${asOf}.xlsx`;
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
    res.send(Buffer.from(buf as ArrayBuffer));
  }),
);

// ---------- Import ----------
api.post(
  '/import/preview',
  upload.fields([
    { name: 'supply', maxCount: 1 },
    { name: 'delivery', maxCount: 1 },
  ]),
  wrap(async (req, res) => {
    const monthId = String(req.body.monthId ?? '');
    if (!monthIdRe.test(monthId)) return res.status(400).json({ error: 'Chọn tháng cần import' });
    const files = req.files as Record<string, Express.Multer.File[]> | undefined;
    const supply = files?.supply?.[0];
    const delivery = files?.delivery?.[0];
    if (!delivery) return res.status(400).json({ error: 'Thiếu file Lịch trả hàng (file số 1)' });
    if (!supply) return res.status(400).json({ error: 'Thiếu file Rà soát cung ứng (file số 2)' });
    const preview = await buildPreview({
      monthId,
      supply: { name: fixName(supply.originalname), buffer: supply.buffer },
      delivery: { name: fixName(delivery.originalname), buffer: delivery.buffer },
      supplySheet: req.body.supplySheet || undefined,
    });
    res.json(preview);
  }),
);

api.post(
  '/import/commit',
  wrap(async (req, res) => {
    const { preview, applyMes } = req.body as { preview: ImportPreview; applyMes?: boolean };
    if (!preview || !monthIdRe.test(preview.monthId) || !Array.isArray(preview.rows)) {
      return res.status(400).json({ error: 'Dữ liệu import không hợp lệ' });
    }
    res.json(await commitPreview(preview, { applyMes: !!applyMes }));
  }),
);

// ---------- Import dữ liệu hằng ngày (sell-in, tồn kho) ----------
async function planRowsOf(monthId: string) {
  return prisma.planRow.findMany({
    where: { monthId },
    select: { id: true, customer: true, productCode: true, customerCode: true, fcInternal: true },
  });
}

api.post(
  '/daily-import/sell-in',
  upload.single('file'),
  wrap(async (req, res) => {
    const monthId = String(req.body.monthId ?? '');
    if (!monthIdRe.test(monthId)) return res.status(400).json({ error: 'Tháng không hợp lệ' });
    if (!req.file) return res.status(400).json({ error: 'Chưa chọn file sell-in' });
    const includePending = req.body.includePending === 'true';
    const wb = await loadWorkbook(req.file.buffer);
    const { sheet, lines, outside } = parseSellIn(wb, monthId);
    const rows = await planRowsOf(monthId);
    const customers: string[] = [...new Set<string>(rows.map((r) => r.customer))];
    // Khớp theo mã đầy đủ, hoặc theo mã gốc (FC ghi 2353718E-DG, bảng kê ghi 2353718E)
    const byKey = new Map<string, number>();
    for (const r of rows) byKey.set(`${r.customer}||${r.productCode}`, r.id);
    for (const r of rows) {
      const k = `${r.customer}||${baseCode(r.productCode)}`;
      if (!byKey.has(k)) byKey.set(k, r.id);
    }
    const custCache = new Map<string, string[]>();

    const byDate: Record<string, Record<number, number>> = {};
    /** Tổng toàn bộ file (mọi ngày đơn hàng) theo dòng kế hoạch – dùng khi ghi cả file vào 1 ngày */
    const total: Record<number, number> = {};
    let minDate = '';
    let maxDate = '';
    const unCust = new Map<string, number>();
    const unProd = new Map<string, { customer: string; code: string; qty: number }>();
    let matchedQty = 0;
    let pendingQty = 0;
    for (const l of lines) {
      if (l.pending && !includePending) {
        pendingQty += l.qty;
        continue;
      }
      if (!custCache.has(l.customerName)) custCache.set(l.customerName, matchCustomers(l.customerName, customers));
      const cands = custCache.get(l.customerName)!;
      if (!cands.length) {
        unCust.set(l.customerName || '(trống)', (unCust.get(l.customerName || '(trống)') ?? 0) + l.qty);
        continue;
      }
      let id: number | undefined;
      for (const c of cands) {
        for (const v of codeVariants(l.productCode)) {
          id = byKey.get(`${c}||${v}`);
          if (id) break;
        }
        if (id) break;
      }
      if (!id) {
        const k = `${cands[0]}||${l.productCode}`;
        const cur = unProd.get(k) ?? { customer: cands[0], code: l.productCode, qty: 0 };
        cur.qty += l.qty;
        unProd.set(k, cur);
        continue;
      }
      total[id] = (total[id] ?? 0) + l.qty;
      if (!minDate || l.date < minDate) minDate = l.date;
      if (!maxDate || l.date > maxDate) maxDate = l.date;
      if (l.date.startsWith(monthId)) {
        byDate[l.date] ??= {};
        byDate[l.date][id] = (byDate[l.date][id] ?? 0) + l.qty;
      }
      matchedQty += l.qty;
    }
    res.json({
      sheet,
      byDate,
      total,
      fileDates: { min: minDate || null, max: maxDate || null, count: new Set(lines.map((l) => l.date)).size },
      dates: Object.keys(byDate).sort(),
      summary: { lines: lines.length, matchedQty, pendingQty, outside },
      unmatchedCustomers: [...unCust.entries()].map(([name, qty]) => ({ name, qty })).sort((a, b) => b.qty - a.qty),
      unmatchedProducts: [...unProd.values()].sort((a, b) => b.qty - a.qty),
    });
  }),
);

api.post(
  '/daily-import/stock',
  upload.single('file'),
  wrap(async (req, res) => {
    const monthId = String(req.body.monthId ?? '');
    if (!monthIdRe.test(monthId)) return res.status(400).json({ error: 'Tháng không hợp lệ' });
    if (!req.file) return res.status(400).json({ error: 'Chưa chọn file tồn kho' });
    const wb = await loadWorkbook(req.file.buffer);
    const { sheet, lines } = parseStock(wb);
    const rows = await planRowsOf(monthId);
    const byCode = new Map<string, typeof rows>();
    const byCustCode = new Map<string, typeof rows>();
    for (const r of rows) {
      byCode.set(r.productCode, [...(byCode.get(r.productCode) ?? []), r]);
      const b = baseCode(r.productCode);
      if (b !== r.productCode) byCode.set(b, [...(byCode.get(b) ?? []), r]);
      if (r.customerCode) byCustCode.set(r.customerCode, [...(byCustCode.get(r.customerCode) ?? []), r]);
    }
    const out: { planRowId: number; north: number; south: number; total: number }[] = [];
    const used = new Set<string>();
    const warnings: string[] = [];
    const shared: string[] = [];
    let unmatched = 0;
    for (const l of lines) {
      let cands: typeof rows | undefined;
      let code = l.productCode;
      for (const v of codeVariants(l.productCode)) {
        cands = byCode.get(v);
        if (cands) {
          code = v;
          break;
        }
      }
      if (!cands && l.altCode) cands = byCustCode.get(l.altCode);
      if (!cands?.length) {
        unmatched++;
        continue;
      }
      if (used.has(code)) {
        warnings.push(`Mã ${code} xuất hiện nhiều dòng trong file tồn (dòng ${l.row}), chỉ lấy dòng đầu tiên.`);
        continue;
      }
      used.add(code);
      // Tồn kho tính theo mã: nếu mã có ở nhiều khách thì gán cho khách có FC nội bộ lớn nhất (giống lịch SX)
      const target = [...cands].sort((a, b) => b.fcInternal - a.fcInternal)[0];
      if (cands.length > 1) shared.push(`${code} → ${target.customer}`);
      out.push({ planRowId: target.id, north: l.north, south: l.south, total: l.total });
    }
    const missing = rows.filter((r) => !out.some((o) => o.planRowId === r.id)).length;
    res.json({ sheet, rows: out, unmatched, missing, shared, warnings });
  }),
);

// ---------- Nhập hằng ngày ----------
const optInt = z.number().int().nullable().optional();
const entrySchema = z.object({
  planRowId: z.number().int(),
  date: z.string().regex(dateRe),
  delivered: optInt,
  sellIn: optInt,
  stockActual: optInt,
  stockNorth: optInt,
  stockSouth: optInt,
  note: z.string().nullable().optional(),
});

api.put(
  '/entries',
  wrap(async (req, res) => {
    const list = z.array(entrySchema).parse(req.body.entries);
    let saved = 0;
    let removed = 0;
    await prisma.$transaction(async (tx) => {
      for (const e of list) {
        const where = { planRowId_date: { planRowId: e.planRowId, date: e.date } };
        const cur = await tx.dailyEntry.findUnique({ where });
        // undefined = giữ nguyên, null = xóa giá trị
        const next = {
          delivered: e.delivered !== undefined ? e.delivered : (cur?.delivered ?? null),
          sellIn: e.sellIn !== undefined ? e.sellIn : (cur?.sellIn ?? null),
          stockNorth: e.stockNorth !== undefined ? e.stockNorth : (cur?.stockNorth ?? null),
          stockSouth: e.stockSouth !== undefined ? e.stockSouth : (cur?.stockSouth ?? null),
          stockActual: e.stockActual !== undefined ? e.stockActual : (cur?.stockActual ?? null),
          note: e.note !== undefined ? e.note || null : (cur?.note ?? null),
        };
        // Tổng tồn = MB + MN khi có nhập theo miền
        if (e.stockNorth !== undefined || e.stockSouth !== undefined) {
          next.stockActual = next.stockNorth == null && next.stockSouth == null ? null : (next.stockNorth ?? 0) + (next.stockSouth ?? 0);
        }
        const empty = next.delivered == null && next.sellIn == null && next.stockActual == null && !next.note;
        if (empty) {
          if (cur) {
            await tx.dailyEntry.delete({ where });
            removed++;
          }
          continue;
        }
        await tx.dailyEntry.upsert({ where, create: { planRowId: e.planRowId, date: e.date, ...next }, update: next });
        saved++;
      }
    });
    res.json({ saved, removed });
  }),
);

// ---------- Sửa kế hoạch ----------
api.put(
  '/plan-rows/:id/batches',
  wrap(async (req, res) => {
    const id = Number(req.params.id);
    const batches = z
      .array(z.object({ qty: z.number().int().min(0), date: z.string().regex(dateRe).nullable(), note: z.string().nullable().optional() }))
      .parse(req.body.batches);
    await prisma.$transaction([
      prisma.productionBatch.deleteMany({ where: { planRowId: id } }),
      prisma.productionBatch.createMany({
        data: batches.filter((b) => b.qty > 0).map((b) => ({ planRowId: id, qty: b.qty, date: b.date, note: b.note ?? null })),
      }),
    ]);
    res.json({ ok: true });
  }),
);

api.patch(
  '/plan-rows/:id',
  wrap(async (req, res) => {
    const id = Number(req.params.id);
    const body = z.object({ note: z.string().nullable().optional() }).parse(req.body);
    await prisma.planRow.update({ where: { id }, data: body });
    res.json({ ok: true });
  }),
);

// ---------- Cài đặt ----------
api.get('/settings', wrap(async (_req, res) => res.json(await getSettings())));

api.put(
  '/settings',
  wrap(async (req, res) => {
    const s = z
      .object({
        workWeekdays: z.array(z.number().int().min(0).max(6)),
        holidays: z.array(z.string().regex(dateRe)),
        kpiRedBelow: z.number().min(0).max(2),
        kpiYellowBelow: z.number().min(0).max(2),
        paceRedBelow: z.number().min(0).max(2),
        dayGoodAt: z.number().min(0).max(5).default(1),
        dayWarnAt: z.number().min(0).max(5).default(0.8),
        minDaysForKpiAlert: z.number().int().min(0).max(31),
        stockDiffPct: z.number().min(0).max(1),
        stockDiffMinQty: z.number().int().min(0),
      })
      .parse(req.body);
    res.json(await saveSettings(s));
  }),
);
