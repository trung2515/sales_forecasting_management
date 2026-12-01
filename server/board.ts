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
      stockNorth: e.stockNorth,
      stockSouth: e.stockSouth,
      note: e.note,
    })),
  };
}
