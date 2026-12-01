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

  // ---------- Đánh giá theo ngày & lũy kế (chỉ tiêu cố định = FC ÷ tổng ngày làm việc) ----------
  const dayTarget = fc / totalWD;
  const isWorkDay = wd.includes(asOf);
  const todayEntry = mine.find((e) => e.date === asOf);
  const daySellIn = todayEntry?.sellIn ?? null;
  const dayPct = fc > 0 && isWorkDay && daySellIn != null ? daySellIn / dayTarget : null;
  const cumTarget = dayTarget * elapsedWD;
  const cumPct = fc > 0 && cumTarget > 0 ? sellInMTD / cumTarget : null;
  const requiredDaily = fc > 0 && remainingWD > 0 ? remainingFcNeed / remainingWD : null;
  const dayLevel = ratioLevel(dayPct, s);
  const cumLevel = ratioLevel(cumPct, s);

  // ---------- Cảnh báo ----------
  const alerts: Alert[] = [];
  const enoughData = elapsedWD >= s.minDaysForKpiAlert;

  if (fc > 0 && enoughData && cumPct != null && cumPct < s.dayWarnAt) {
    alerts.push({
      type: 'pace',
      level: cumPct < s.paceRedBelow ? 'red' : 'yellow',
      message: `Chậm tiến độ: lũy kế đạt ${(cumPct * 100).toFixed(0)}% chỉ tiêu đến hôm nay (đã bán ${fmt(sellInMTD)} / cần ${fmt(cumTarget)})${requiredDaily != null ? `, cần bán ~${fmt(requiredDaily)}/ngày để kịp FC` : ''}`,
    });
  }

  if (fc > 0 && enoughData && projectedPct != null) {
    if (projectedPct < s.kpiRedBelow) {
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
    daySellIn,
    dayTarget,
    dayPct,
    dayLevel,
    cumTarget,
    cumPct,
    cumLevel,
    requiredDaily,
    level,
    alerts,
  };
}

/** Màu theo tỷ lệ so với chỉ tiêu: ≥ dayGoodAt xanh, ≥ dayWarnAt vàng, còn lại đỏ */
export function ratioLevel(ratio: number | null, s: Settings): Level {
  if (ratio == null || !Number.isFinite(ratio)) return 'gray';
  return ratio >= s.dayGoodAt ? 'green' : ratio >= s.dayWarnAt ? 'yellow' : 'red';
}

export interface Totals {
  daySellIn: number;
  dayTarget: number;
  dayPct: number | null;
  cumTarget: number;
  cumPct: number | null;
  requiredDaily: number;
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
    daySellIn: 0, dayTarget: 0, cumTarget: 0, requiredDaily: 0, dayEntered: false,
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
    t.daySellIn += m.daySellIn ?? 0;
    if (m.daySellIn != null) t.dayEntered = true;
    t.dayTarget += m.dayTarget;
    t.cumTarget += m.cumTarget;
    t.requiredDaily += m.requiredDaily ?? 0;
    if (m.level === 'red') t.red++;
    if (m.level === 'yellow') t.yellow++;
  }
  const r = (a: number, b: number) => (b > 0 ? a / b : null);
  const { dayEntered, ...rest } = t;
  return {
    ...rest,
    dayPct: dayEntered ? r(t.daySellIn, t.dayTarget) : null,
    cumPct: r(t.sellIn, t.cumTarget),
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
  kpi: 'KPI tháng',
  pace: 'Chậm tiến độ lũy kế',
  supply_short: 'Thiếu hàng so với FC',
  stockout: 'Sắp hết hàng',
  factory_late: 'Nhà máy trễ',
  stock_diff: 'Lệch kho',
  over_fc_customer: 'Vượt FC khách',
};

// ---------- Theo dõi trả hàng so với lịch SX ----------

export type BatchStatus = 'early' | 'on_time' | 'late' | 'partial' | 'overdue' | 'pending' | 'no_date';

export interface BatchTrack {
  date: string | null;
  qty: number;
  note?: string | null;
  delivered: number;
  /** Các lần trả được tính cho đợt này (phân bổ theo thứ tự thời gian) */
  pieces: { date: string; qty: number }[];
  /** Ngày trả đủ (nếu đã đủ) */
  doneDate: string | null;
  /** Lệch so với lịch (ngày): âm = sớm, dương = trễ. Chưa trả đủ thì tính đến ngày "tính đến" */
  daysDiff: number | null;
  status: BatchStatus;
}

export interface DeliveryTrack {
  batches: BatchTrack[];
  /** Hàng trả vượt lịch SX */
  extra: { date: string; qty: number }[];
  /** Trạng thái theo ngày trả: ngày đó trả cho đợt sớm/đúng/trễ */
  byDate: Record<string, BatchStatus>;
  summary: { batches: number; done: number; early: number; onTime: number; late: number; overdue: number };
}

export function daysBetween(a: string, b: string) {
  const [y1, m1, d1] = a.split('-').map(Number);
  const [y2, m2, d2] = b.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
}

export const BATCH_STATUS_LABEL: Record<BatchStatus, string> = {
  early: 'Trả sớm',
  on_time: 'Đúng hạn',
  late: 'Trả trễ',
  partial: 'Đang trả',
  overdue: 'Quá hạn',
  pending: 'Chưa đến hạn',
  no_date: 'Chưa có ngày',
};

/**
 * Phân bổ các lần trả hàng thực tế vào các đợt lịch SX theo thứ tự thời gian (FIFO),
 * để biết mỗi đợt được trả sớm, đúng hạn hay trễ.
 */
export function trackDeliveries(row: PlanRowDTO, entries: EntryDTO[], asOfRaw: string): DeliveryTrack {
  const asOf = clampAsOf(row.monthId, asOfRaw);
  const deliveries = entries
    .filter((e) => e.planRowId === row.id && e.date <= asOf && (e.delivered ?? 0) > 0)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((e) => ({ date: e.date, qty: e.delivered! }));
  const batches: BatchTrack[] = [...row.batches]
    .filter((b) => b.qty > 0)
    .sort((a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999'))
    .map((b) => ({ date: b.date, qty: b.qty, note: b.note, delivered: 0, pieces: [], doneDate: null, daysDiff: null, status: 'pending' as BatchStatus }));

  const extra: { date: string; qty: number }[] = [];
  let bi = 0;
  for (const d of deliveries) {
    let left = d.qty;
    while (left > 0 && bi < batches.length) {
      const b = batches[bi];
      const take = Math.min(left, b.qty - b.delivered);
      b.delivered += take;
      b.pieces.push({ date: d.date, qty: take });
      left -= take;
      if (b.delivered >= b.qty) {
        b.doneDate = d.date;
        bi++;
      }
    }
    if (left > 0) extra.push({ date: d.date, qty: left });
  }

  const byDate: Record<string, BatchStatus> = {};
  const summary = { batches: batches.length, done: 0, early: 0, onTime: 0, late: 0, overdue: 0 };
  for (const b of batches) {
    if (!b.date) {
      b.status = b.delivered >= b.qty ? 'on_time' : 'no_date';
    } else if (b.doneDate) {
      b.daysDiff = daysBetween(b.date, b.doneDate);
      b.status = b.daysDiff < 0 ? 'early' : b.daysDiff === 0 ? 'on_time' : 'late';
    } else if (b.date < asOf) {
      b.daysDiff = daysBetween(b.date, asOf);
      b.status = 'overdue';
    } else {
      b.status = b.delivered > 0 ? 'partial' : 'pending';
    }
    if (b.doneDate) summary.done++;
    if (b.status === 'early') summary.early++;
    if (b.status === 'on_time') summary.onTime++;
    if (b.status === 'late') summary.late++;
    if (b.status === 'overdue') summary.overdue++;
    // Màu của ngày trả: theo đợt mà lần trả đó được tính vào
    for (const p of b.pieces) {
      const st: BatchStatus = !b.date ? 'on_time' : p.date < b.date ? 'early' : p.date === b.date ? 'on_time' : 'late';
      const prev = byDate[p.date];
      byDate[p.date] = prev === 'late' || st === 'late' ? 'late' : prev === 'early' || st === 'early' ? 'early' : st;
    }
  }
  return { batches, extra, byDate, summary };
}

// ---------- Số liệu theo ngày của 1 dòng ----------

export interface DayCell {
  date: string;
  sellIn: number | null;
  delivered: number | null;
  /** Tồn cuối ngày: số kiểm thực tế nếu có, không thì tồn sổ sách */
  stock: number | null;
  stockCounted: boolean;
  planned: number;
  future: boolean;
  working: boolean;
  /** % sell-in so với chỉ tiêu ngày (chỉ ngày làm việc đã nhập số) */
  dayPct: number | null;
  dayLevel: Level;
}

export function daySeries(row: PlanRowDTO, entries: EntryDTO[], asOfRaw: string, s: Settings): DayCell[] {
  const asOf = clampAsOf(row.monthId, asOfRaw);
  const wd = new Set(workingDays(row.monthId, s));
  const mine = new Map<string, EntryDTO>();
  for (const e of entries) if (e.planRowId === row.id) mine.set(e.date, e);
  const plannedBy = new Map<string, number>();
  for (const b of row.batches) if (b.date) plannedBy.set(b.date, (plannedBy.get(b.date) ?? 0) + b.qty);

  const dayTarget = row.fcInternal / Math.max(wd.size, 1);
  // Tồn chạy: bắt đầu từ tồn đầu kỳ (nếu có); gặp ngày kiểm kho thì lấy số kiểm
  let stock: number | null = row.openingStock;
  return monthDays(row.monthId).map((d) => {
    const e = mine.get(d);
    const future = d > asOf;
    let counted = false;
    if (!future) {
      if (e?.stockActual != null) {
        stock = e.stockActual;
        counted = true;
      } else if (stock != null) {
        stock += (e?.delivered ?? 0) - (e?.sellIn ?? 0);
      }
    }
    const dayPct = !future && wd.has(d) && e?.sellIn != null && dayTarget > 0 ? e.sellIn / dayTarget : null;
    return {
      dayPct,
      dayLevel: ratioLevel(dayPct, s),
      date: d,
      sellIn: e?.sellIn ?? null,
      delivered: e?.delivered ?? null,
      stock: future ? null : stock,
      stockCounted: counted,
      planned: plannedBy.get(d) ?? 0,
      future,
      working: wd.has(d),
    };
  });
}
