import type { Alert, EntryDTO, Level, PlanRowDTO, RowMetrics, Settings } from './types';

// ---------- Ngày tháng (luôn dùng chuỗi YYYY-MM-DD để tránh lệch múi giờ) ----------

export function pad(n: number) {
  return String(n).padStart(2, '0');
}

export function toISODate(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function todayISO() {
  return toISODate(new Date());
}

export function monthDays(monthId: string): string[] {
  const [y, m] = monthId.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: last }, (_, i) => `${monthId}-${pad(i + 1)}`);
}

export function weekday(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function workingDays(monthId: string, s: Settings): string[] {
  const hol = new Set(s.holidays);
  return monthDays(monthId).filter((d) => s.workWeekdays.includes(weekday(d)) && !hol.has(d));
}

export function monthLabel(monthId: string) {
  const [y, m] = monthId.split('-');
  return `Tháng ${Number(m)}/${y}`;
}

/** Ngày "tính đến": kẹp trong phạm vi tháng */
export function clampAsOf(monthId: string, asOf: string) {
  const days = monthDays(monthId);
  if (asOf < days[0]) return days[0];
  if (asOf > days[days.length - 1]) return days[days.length - 1];
  return asOf;
}

// ---------- Tính chỉ số cho 1 dòng kế hoạch ----------

const LEVEL_RANK: Record<Level, number> = { gray: 0, green: 1, yellow: 2, red: 3 };

export function worstLevel(levels: Level[]): Level {
  return levels.reduce<Level>((w, l) => (LEVEL_RANK[l] > LEVEL_RANK[w] ? l : w), 'green');
}

const fmt = (n: number) => Math.round(n).toLocaleString('vi-VN');

export function computeRow(
  row: PlanRowDTO,
  entries: EntryDTO[],
  asOfRaw: string,
  s: Settings,
): RowMetrics {
  const asOf = clampAsOf(row.monthId, asOfRaw);
  const wd = workingDays(row.monthId, s);
  const totalWD = Math.max(wd.length, 1);
  const elapsedWD = wd.filter((d) => d <= asOf).length;
  const remainingWD = totalWD - elapsedWD;
  const timePct = elapsedWD / totalWD;

  const mine = entries
    .filter((e) => e.planRowId === row.id && e.date <= asOf)
    .sort((a, b) => a.date.localeCompare(b.date));

  let deliveredMTD = 0;
  let sellInMTD = 0;
  for (const e of mine) {
    deliveredMTD += e.delivered ?? 0;
    sellInMTD += e.sellIn ?? 0;
  }

  // Mốc tính tồn kho: tồn đầu kỳ của kế hoạch; nếu file không có thì lấy lần kiểm kho đầu tiên
  const counted = mine.filter((e) => e.stockActual != null);
  let stockBase: RowMetrics['stockBase'];
  if (row.openingStock != null) stockBase = { source: 'plan', date: null, qty: row.openingStock };
  else if (counted.length) stockBase = { source: 'count', date: counted[0].date, qty: counted[0].stockActual! };
  else stockBase = { source: 'none', date: null, qty: 0 };

  /** Tồn sổ sách cuối ngày d = mốc + nhập - bán sau ngày mốc */
  const bookAt = (d: string) => {
    let q = stockBase.qty;
    for (const e of mine) {
      if (e.date > d) break;
      if (stockBase.date && e.date <= stockBase.date) continue;
      q += (e.delivered ?? 0) - (e.sellIn ?? 0);
    }
    return q;
  };
  const bookStock = bookAt(asOf);

  // Lần kiểm kho gần nhất (bỏ qua lần dùng làm mốc): so với sổ sách
  let lastCount: RowMetrics['lastCount'] = null;
  const c = counted[counted.length - 1];
  if (c && !(stockBase.source === 'count' && c.date === stockBase.date)) {
    const book = bookAt(c.date);
    lastCount = { date: c.date, actual: c.stockActual!, book, diff: c.stockActual! - book };
  }
  // Tồn hiện tại = lần kiểm gần nhất + nhập sau đó - bán sau đó
  let currentStock = bookStock;
  if (c) {
    currentStock = c.stockActual!;
    for (const e of mine) if (e.date > c.date) currentStock += (e.delivered ?? 0) - (e.sellIn ?? 0);
  }

  const plannedProduction = row.batches.reduce((t, b) => t + (b.qty || 0), 0);
  const remainingSupply = Math.max(0, plannedProduction - deliveredMTD);
  const plannedDueByAsOf = row.batches
    .filter((b) => b.date && b.date < asOf)
    .reduce((t, b) => t + (b.qty || 0), 0);
  const factoryLateQty = Math.max(0, plannedDueByAsOf - deliveredMTD);

  const fc = row.fcInternal;
  const pct = fc > 0 ? sellInMTD / fc : null;
  const pace = pct != null && timePct > 0 ? pct / timePct : null;
  const dailyRate = elapsedWD > 0 ? sellInMTD / elapsedWD : 0;
  const available = Math.max(0, currentStock) + remainingSupply;
  const projected = sellInMTD + Math.min(dailyRate * remainingWD, available);
  const projectedPct = fc > 0 ? projected / fc : null;
  const stockKnown = stockBase.source !== 'none';
  const daysOfCover = stockKnown && dailyRate > 0 ? Math.max(0, currentStock) / dailyRate : null;
  const remainingFcNeed = Math.max(0, fc - sellInMTD);
  const supplyGap = available - remainingFcNeed; // < 0 => không đủ hàng để đạt FC

  // ---------- Cảnh báo ----------
  const alerts: Alert[] = [];
  const enoughData = elapsedWD >= s.minDaysForKpiAlert;

  if (fc > 0 && enoughData && projectedPct != null) {
    if (projectedPct < s.kpiRedBelow || (pace != null && pace < s.paceRedBelow)) {
      alerts.push({
        type: 'kpi',
        level: 'red',
        message: `Dự báo đạt ${(projectedPct * 100).toFixed(0)}% FC nội bộ (đang đạt ${((pct ?? 0) * 100).toFixed(0)}%, thời gian ${(timePct * 100).toFixed(0)}%)`,
      });
    } else if (projectedPct < s.kpiYellowBelow) {
      alerts.push({
        type: 'kpi',
        level: 'yellow',
        message: `Có nguy cơ không đạt: dự báo ${(projectedPct * 100).toFixed(0)}% FC nội bộ`,
      });
    }
  }

  if (stockKnown && fc > 0 && remainingWD > 0 && supplyGap < 0) {
    alerts.push({
      type: 'supply_short',
      level: 'red',
      message: `Thiếu ${fmt(-supplyGap)} để đạt FC (tồn ${fmt(Math.max(0, currentStock))} + SX còn lại ${fmt(remainingSupply)} < cần ${fmt(remainingFcNeed)})`,
    });
  }

  if (daysOfCover != null && remainingWD > 0 && daysOfCover < remainingWD && remainingSupply === 0) {
    alerts.push({
      type: 'stockout',
      level: daysOfCover < 3 ? 'red' : 'yellow',
      message: `Tồn chỉ đủ bán ~${daysOfCover.toFixed(1)} ngày, còn ${remainingWD} ngày làm việc và không còn lô SX`,
    });
  } else if (stockKnown && currentStock <= 0 && remainingWD > 0 && fc > sellInMTD) {
    alerts.push({ type: 'stockout', level: 'red', message: 'Đã hết hàng' });
  }

  if (factoryLateQty > 0) {
    const due = row.batches.filter((b) => b.date && b.date < asOf).map((b) => b.date!.slice(8, 10) + '/' + b.date!.slice(5, 7));
    alerts.push({
      type: 'factory_late',
      level: 'yellow',
      message: `Nhà máy trả thiếu ${fmt(factoryLateQty)} so với lịch SX (hẹn ${due.join(', ')})`,
    });
  }

  if (lastCount) {
    const base = Math.max(Math.abs(lastCount.book), 1);
    if (Math.abs(lastCount.diff) >= s.stockDiffMinQty && Math.abs(lastCount.diff) / base >= s.stockDiffPct) {
      alerts.push({
        type: 'stock_diff',
        level: 'yellow',
        message: `Lệch kho ${lastCount.diff > 0 ? '+' : ''}${fmt(lastCount.diff)} (thực tế ${fmt(lastCount.actual)} / sổ sách ${fmt(lastCount.book)}) ngày ${lastCount.date.slice(8)}/${lastCount.date.slice(5, 7)}`,
      });
    }
  }

  if (row.fcCustomer > 0 && projected > row.fcCustomer * 1.1) {
    alerts.push({
      type: 'over_fc_customer',
      level: 'yellow',
      message: `Dự báo bán ${fmt(projected)} vượt FC khách hàng ${fmt(row.fcCustomer)}`,
    });
  }

  let level: Level = alerts.length ? worstLevel(alerts.map((a) => a.level)) : 'green';
  if (fc === 0 && sellInMTD === 0) level = alerts.length ? level : 'gray';
  else if (!enoughData && !alerts.length) level = 'gray';

  return {
    deliveredMTD,
    sellInMTD,
    sellInValueMTD: sellInMTD * row.price,
    fcInternalValue: fc * row.price,
    bookStock,
    stockBase,
    lastCount,
    currentStock,
    plannedProduction,
    remainingSupply,
    plannedDueByAsOf,
    factoryLateQty,
    pct,
    timePct,
    pace,
    dailyRate,
    projected,
    projectedPct,
    daysOfCover,
    remainingFcNeed,
    supplyGap,
    level,
    alerts,
  };
}

export interface Totals {
  fcInternal: number;
  fcCustomer: number;
  fcInternalValue: number;
  sellIn: number;
  sellInValue: number;
  projected: number;
  projectedValue: number;
  delivered: number;
  pct: number | null;
  pctValue: number | null;
  projectedPct: number | null;
  projectedPctValue: number | null;
  red: number;
  yellow: number;
  rows: number;
}

export function sumTotals(items: { row: PlanRowDTO; m: RowMetrics }[]): Totals {
  const t = {
    fcInternal: 0, fcCustomer: 0, fcInternalValue: 0, sellIn: 0, sellInValue: 0,
    projected: 0, projectedValue: 0, delivered: 0, red: 0, yellow: 0, rows: items.length,
  };
  for (const { row, m } of items) {
    t.fcInternal += row.fcInternal;
    t.fcCustomer += row.fcCustomer;
    t.fcInternalValue += m.fcInternalValue;
    t.sellIn += m.sellInMTD;
    t.sellInValue += m.sellInValueMTD;
    t.projected += m.projected;
    t.projectedValue += m.projected * row.price;
    t.delivered += m.deliveredMTD;
    if (m.level === 'red') t.red++;
    if (m.level === 'yellow') t.yellow++;
  }
  const r = (a: number, b: number) => (b > 0 ? a / b : null);
  return {
    ...t,
    pct: r(t.sellIn, t.fcInternal),
    pctValue: r(t.sellInValue, t.fcInternalValue),
    projectedPct: r(t.projected, t.fcInternal),
    projectedPctValue: r(t.projectedValue, t.fcInternalValue),
  };
}

/** Chuỗi lũy kế sell-in theo ngày so với đường mục tiêu tuyến tính (theo ngày làm việc) */
export function cumulativeSeries(rows: PlanRowDTO[], entries: EntryDTO[], monthId: string, s: Settings, asOf: string) {
  const ids = new Set(rows.map((r) => r.id));
  const fc = rows.reduce((t, r) => t + r.fcInternal, 0);
  const wd = new Set(workingDays(monthId, s));
  const total = Math.max(wd.size, 1);
  const byDay = new Map<string, number>();
  for (const e of entries) {
    if (!ids.has(e.planRowId)) continue;
    byDay.set(e.date, (byDay.get(e.date) ?? 0) + (e.sellIn ?? 0));
  }
  let cum = 0;
  let wdCount = 0;
  return monthDays(monthId).map((d) => {
    if (wd.has(d)) wdCount++;
    cum += byDay.get(d) ?? 0;
    return {
      date: d,
      label: d.slice(8),
      target: Math.round((fc * wdCount) / total),
      actual: d <= asOf ? cum : null,
      daily: byDay.get(d) ?? 0,
    };
  });
}

export const LEVEL_LABEL: Record<Level, string> = {
  red: 'Không đạt',
  yellow: 'Cần chú ý',
  green: 'Đạt',
  gray: 'Chưa đủ dữ liệu',
};

export const ALERT_LABEL: Record<string, string> = {
  kpi: 'KPI',
  supply_short: 'Thiếu hàng so với FC',
  stockout: 'Sắp hết hàng',
  factory_late: 'Nhà máy trễ',
  stock_diff: 'Lệch kho',
  over_fc_customer: 'Vượt FC khách',
};
