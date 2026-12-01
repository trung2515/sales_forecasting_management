export interface Settings {
  /** Ngày làm việc trong tuần: 0 = CN, 1 = T2 ... 6 = T7 */
  workWeekdays: number[];
  /** Ngày nghỉ lễ YYYY-MM-DD */
  holidays: string[];
  /** Dự báo cuối tháng dưới ngưỡng này (so với FC nội bộ) => đỏ */
  kpiRedBelow: number;
  /** Dự báo cuối tháng dưới ngưỡng này => vàng */
  kpiYellowBelow: number;
  /** Tiến độ lũy kế dưới ngưỡng này => cảnh báo đỏ (dưới dayWarnAt => cảnh báo vàng) */
  paceRedBelow: number;
  /** Đánh giá ngày / lũy kế: đạt (xanh) khi ≥ ngưỡng này so với chỉ tiêu */
  dayGoodAt: number;
  /** Đánh giá ngày / lũy kế: dưới ngưỡng này là không đạt (đỏ); ở giữa là vàng */
  dayWarnAt: number;
  /** Số ngày làm việc tối thiểu đã qua trước khi cảnh báo KPI */
  minDaysForKpiAlert: number;
  /** Lệch kho (thực tế vs sổ sách) vượt % này => cảnh báo */
  stockDiffPct: number;
  /** ...và vượt số lượng tối thiểu này */
  stockDiffMinQty: number;
}

export const DEFAULT_SETTINGS: Settings = {
  workWeekdays: [1, 2, 3, 4, 5, 6],
  holidays: [],
  kpiRedBelow: 0.8,
  kpiYellowBelow: 0.95,
  paceRedBelow: 0.5,
  dayGoodAt: 1,
  dayWarnAt: 0.8,
  minDaysForKpiAlert: 3,
  stockDiffPct: 0.05,
  stockDiffMinQty: 10,
};

export interface BatchDTO {
  id?: number;
  qty: number;
  date: string | null;
  note?: string | null;
}

export interface EntryDTO {
  planRowId: number;
  date: string;
  delivered: number | null;
  sellIn: number | null;
  stockActual: number | null;
  stockNorth?: number | null;
  stockSouth?: number | null;
  note?: string | null;
}

export interface PlanRowDTO {
  id: number;
  monthId: string;
  customer: string;
  productCode: string;
  productName: string;
  isKey: boolean;
  channel: string | null;
  customerCode: string | null;
  price: number;
  /** null = file kế hoạch không có tồn đầu kỳ, lấy lần kiểm kho đầu tiên làm mốc */
  openingStock: number | null;
  fcInternal: number;
  fcCustomer: number;
  factoryReturnQty: number | null;
  factoryReturnDate: string | null;
  note: string | null;
  batches: BatchDTO[];
}

export interface MonthBoardDTO {
  monthId: string;
  rows: PlanRowDTO[];
  entries: EntryDTO[];
  settings: Settings;
}

export type Level = 'red' | 'yellow' | 'green' | 'gray';

export type AlertType =
  | 'kpi'
  | 'pace'
  | 'supply_short'
  | 'stockout'
  | 'factory_late'
  | 'stock_diff'
  | 'over_fc_customer';

export interface Alert {
  type: AlertType;
  level: Level;
  message: string;
}

export interface RowMetrics {
  deliveredMTD: number;
  sellInMTD: number;
  sellInValueMTD: number;
  fcInternalValue: number;
  bookStock: number;
  /** Mốc tính tồn: tồn đầu kỳ trong kế hoạch, hoặc lần kiểm kho đầu tiên */
  stockBase: { source: 'plan' | 'count' | 'none'; date: string | null; qty: number };
  lastCount: { date: string; actual: number; book: number; diff: number } | null;
  currentStock: number;
  plannedProduction: number;
  remainingSupply: number;
  plannedDueByAsOf: number;
  factoryLateQty: number;
  pct: number | null;
  timePct: number;
  pace: number | null;
  dailyRate: number;
  projected: number;
  projectedPct: number | null;
  daysOfCover: number | null;
  remainingFcNeed: number;
  supplyGap: number;
  /** Sell-in của ngày "tính đến" (null = chưa nhập) */
  daySellIn: number | null;
  /** Chỉ tiêu ngày cố định = FC nội bộ ÷ tổng ngày làm việc */
  dayTarget: number;
  dayPct: number | null;
  dayLevel: Level;
  /** Chỉ tiêu lũy kế đến ngày "tính đến" */
  cumTarget: number;
  cumPct: number | null;
  cumLevel: Level;
  /** Cần bán bình quân mỗi ngày làm việc còn lại để kịp FC */
  requiredDaily: number | null;
  level: Level;
  alerts: Alert[];
}

export interface ImportPreviewRow {
  customer: string;
  customerCode: string | null;
  productCode: string;
  productName: string;
  price: number;
  /** null = file kế hoạch không có tồn đầu kỳ, lấy lần kiểm kho đầu tiên làm mốc */
  openingStock: number | null;
  fcInternal: number;
  fcCustomer: number;
  batches: BatchDTO[];
  factoryReturnQty: number | null;
  factoryReturnDate: string | null;
  isKey: boolean;
  channel: string | null;
  issues: string[];
}

export interface ImportPreview {
  monthId: string;
  supplySheet: string;
  supplyColumns: Record<string, string>;
  deliverySheet: string | null;
  rows: ImportPreviewRow[];
  warnings: string[];
  /** Trả thực tế lấy từ dữ liệu MES (sheet MEGS...) nếu có */
  mesDeliveries: { productCode: string; date: string; qty: number }[];
  fileNames: string[];
}
