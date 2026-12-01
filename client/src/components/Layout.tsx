import { NavLink, Outlet } from 'react-router-dom';
import { BarChart3, CalendarDays, ClipboardEdit, FileDown, Settings, Table2, TrendingUp, Upload } from 'lucide-react';
import { monthLabel } from '../../../shared/calc';
import { useAppState } from '../lib/app-state';
import { api } from '../lib/api';
import { DateInput } from './ui';
import { cn } from '../lib/format';

const nav = [
  { to: '/', label: 'Dashboard KPI', icon: BarChart3 },
  { to: '/board', label: 'Bảng quản lý', icon: Table2 },
  { to: '/daily', label: 'Nhập hằng ngày', icon: ClipboardEdit },
  { to: '/import', label: 'Import đầu tháng', icon: Upload },
  { to: '/settings', label: 'Cài đặt', icon: Settings },
];

export function Layout() {
  const { months, monthId, setMonthId, asOf, setAsOf } = useAppState();
  return (
    <div className="flex h-full">
      <aside className="flex w-14 shrink-0 flex-col bg-slate-900 text-slate-300 2xl:w-56">
        <div className="flex items-center gap-2.5 px-2.5 py-4 2xl:px-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-500 text-white shadow">
            <TrendingUp size={20} />
          </div>
          <div className="hidden 2xl:block">
            <div className="text-[15px] font-semibold leading-tight text-white">Sales Forecast</div>
            <div className="text-[11px] text-slate-400">Quản lý FC & KPI bán hàng</div>
          </div>
        </div>
        <nav className="flex-1 space-y-0.5 px-2 py-2 2xl:px-3">
          {nav.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              title={label}
              className={({ isActive }) =>
                cn(
                  'flex items-center justify-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors 2xl:justify-start',
                  isActive ? 'bg-brand-500 font-medium text-white shadow-sm shadow-brand-900/40' : 'text-slate-300 hover:bg-white/5 hover:text-white',
                )
              }
            >
              <Icon size={17} className="shrink-0" /> <span className="hidden 2xl:inline">{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="hidden border-t border-white/10 px-5 py-3 text-[11px] text-slate-500 2xl:block">Dữ liệu lưu tại data/app.db</div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-white px-4 py-2 xl:px-6">
          <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1">
            <label className="flex items-center gap-2 px-2 text-xs font-medium text-slate-500">
              <CalendarDays size={15} /> Tháng
            </label>
            <select
              value={monthId ?? ''}
              onChange={(e) => setMonthId(e.target.value)}
              disabled={!months.length}
              className="rounded-md border border-slate-200 bg-white px-2 py-1 text-sm font-medium text-slate-800 outline-none focus:border-brand-500"
            >
              {!months.length && <option value="">Chưa có dữ liệu</option>}
              {months.map((m) => (
                <option key={m.id} value={m.id}>
                  {monthLabel(m.id)} · {m.rows} mã
                </option>
              ))}
            </select>
            <span className="px-2 text-xs font-medium text-slate-500">Tính đến</span>
            <DateInput value={asOf} onCommit={setAsOf} className="rounded-md! border-slate-200!" />
          </div>
          <div className="flex-1" />
          {monthId && (
            <a
              href={api.exportUrl(monthId, asOf)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand-500 px-3 py-1.5 text-sm font-medium text-white shadow-sm hover:bg-brand-600"
            >
              <FileDown size={16} /> Xuất Excel
            </a>
          )}
        </header>
        <main className="min-h-0 flex-1 overflow-auto px-4 py-3 xl:px-6 xl:py-4">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
