import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { computeRow, todayISO } from '../../../shared/calc';
import type { MonthBoardDTO, PlanRowDTO, RowMetrics } from '../../../shared/types';
import { api, type MonthInfo } from './api';

interface AppState {
  months: MonthInfo[];
  monthId: string | null;
  setMonthId: (id: string) => void;
  asOf: string;
  setAsOf: (d: string) => void;
}

const Ctx = createContext<AppState | null>(null);

export function AppStateProvider({ children }: { children: ReactNode }) {
  const monthsQ = useQuery({ queryKey: ['months'], queryFn: api.months });
  const [monthId, setMonthIdState] = useState<string | null>(() => localStorageGet('monthId'));
  const [asOf, setAsOf] = useState(todayISO());

  const months = monthsQ.data ?? [];
  useEffect(() => {
    if (!months.length) return;
    if (!monthId || !months.some((m) => m.id === monthId)) {
      const current = todayISO().slice(0, 7);
      setMonthIdState(months.find((m) => m.id === current)?.id ?? months[0].id);
    }
  }, [months, monthId]);

  const setMonthId = (id: string) => {
    setMonthIdState(id);
    localStorageSet('monthId', id);
    // Đổi tháng: đặt ngày tính đến hợp lý (hôm nay nếu cùng tháng, ngược lại cuối tháng)
    const today = todayISO();
    if (today.startsWith(id)) setAsOf(today);
    else if (today > id) {
      const [y, m] = id.split('-').map(Number);
      setAsOf(`${id}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`);
    } else setAsOf(`${id}-01`);
  };

  return <Ctx.Provider value={{ months, monthId, setMonthId, asOf, setAsOf }}>{children}</Ctx.Provider>;
}

export function useAppState() {
  const v = useContext(Ctx);
  if (!v) throw new Error('AppStateProvider missing');
  return v;
}

export interface ComputedRow {
  row: PlanRowDTO;
  m: RowMetrics;
}

/** Tải bảng tháng đang chọn và tính chỉ số cho từng dòng */
export function useBoard() {
  const { monthId, asOf } = useAppState();
  const q = useQuery<MonthBoardDTO>({
    queryKey: ['board', monthId],
    queryFn: () => api.board(monthId!),
    enabled: !!monthId,
  });
  const computed = useMemo<ComputedRow[]>(() => {
    if (!q.data) return [];
    return q.data.rows.map((row) => ({ row, m: computeRow(row, q.data!.entries, asOf, q.data!.settings) }));
  }, [q.data, asOf]);
  return { ...q, computed };
}

function localStorageGet(k: string) {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}
function localStorageSet(k: string, v: string) {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* ignore */
  }
}
