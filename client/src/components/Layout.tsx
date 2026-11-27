import { NavLink, Outlet } from 'react-router-dom';
import { BarChart3, ClipboardEdit, FileDown, Settings, Table2, Upload } from 'lucide-react';
import { monthLabel } from '../../../shared/calc';
import { useAppState } from '../lib/app-state';
import { api } from '../lib/api';
import { cn } from '../lib/format';
import { Input, Select } from './ui';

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
      <aside className="flex w-56 shrink-0 flex-col border-r border-slate-200 bg-white">
        <div className="px-4 py-4">
          <div className="text-base font-bold text-sky-800">Sales Forecast</div>
          <div className="text-xs text-slate-500">Quản lý FC & KPI bán hàng</div>
        </div>
        <nav className="flex-1 space-y-0.5 px-2">
          {nav.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                cn('flex items-center gap-2 rounded-md px-3 py-2 text-sm', isActive ? 'bg-sky-50 font-medium text-sky-800' : 'text-slate-600 hover:bg-slate-50')
              }
            >
              <Icon size={16} /> {label}
            </NavLink>
          ))}
        </nav>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center gap-3 border-b border-slate-200 bg-white px-5 py-2.5">
          <label className="flex items-center gap-2 text-sm text-slate-600">
            Tháng
            <Select value={monthId ?? ''} onChange={(e) => setMonthId(e.target.value)} disabled={!months.length}>
              {!months.length && <option value="">Chưa có dữ liệu</option>}
              {months.map((m) => (
                <option key={m.id} value={m.id}>
                  {monthLabel(m.id)} ({m.rows} mã)
                </option>
              ))}
            </Select>
          </label>
          <label className="flex items-center gap-2 text-sm text-slate-600">
            Tính đến ngày
            <Input type="date" value={asOf} onChange={(e) => e.target.value && setAsOf(e.target.value)} />
          </label>
          <div className="flex-1" />
          {monthId && (
            <a
              href={api.exportUrl(monthId, asOf)}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
            >
              <FileDown size={16} /> Xuất Excel
            </a>
          )}
        </header>
        <main className="min-h-0 flex-1 overflow-auto p-5">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
