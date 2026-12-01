import { useEffect, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react';
import type { Level } from '../../../shared/types';
import { LEVEL_LABEL } from '../../../shared/calc';
import { cn } from '../lib/format';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

export function Button({ variant = 'primary', className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  const v: Record<Variant, string> = {
    primary: 'bg-brand-600 text-white shadow-sm hover:bg-brand-700 disabled:bg-brand-200 disabled:shadow-none',
    secondary: 'bg-white border border-slate-300 text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-50',
    ghost: 'text-slate-600 hover:bg-slate-100',
    danger: 'bg-rose-600 text-white hover:bg-rose-700',
  };
  return (
    <button
      {...p}
      className={cn(
        'inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors disabled:cursor-not-allowed',
        v[variant],
        className,
      )}
    />
  );
}

export function Card({ title, subtitle, actions, children, className, bodyClassName }: { title?: ReactNode; subtitle?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; bodyClassName?: string }) {
  return (
    <section className={cn('rounded-xl border border-slate-200 bg-white shadow-sm', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
          <div>
            {title && <h2 className="text-sm font-semibold text-slate-800">{title}</h2>}
            {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-2">{actions}</div>
        </header>
      )}
      <div className={cn('p-5', bodyClassName)}>{children}</div>
    </section>
  );
}

export function PageHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <div className="min-w-0">
        <h1 className="text-lg font-semibold tracking-tight text-slate-900">{title}</h1>
        {description && <p className="hidden text-xs text-slate-500 lg:block">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex rounded-lg bg-slate-100 p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            'rounded-md px-3 py-1 text-sm font-medium transition-colors',
            o.value === value ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-500 hover:text-slate-700',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Input({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...p}
      className={cn(
        'rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-100',
        className,
      )}
    />
  );
}

export function Select({ className, ...p }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...p}
      className={cn('rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100', className)}
    />
  );
}

const levelCls: Record<Level, string> = {
  red: 'bg-rose-50 text-rose-700 ring-rose-200',
  yellow: 'bg-amber-50 text-amber-800 ring-amber-200',
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  gray: 'bg-slate-50 text-slate-500 ring-slate-200',
};
const levelDot: Record<Level, string> = { red: 'bg-rose-500', yellow: 'bg-amber-400', green: 'bg-emerald-500', gray: 'bg-slate-300' };

export function LevelBadge({ level, children }: { level: Level; children?: ReactNode }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset', levelCls[level])}>
      <span className={cn('h-1.5 w-1.5 rounded-full', levelDot[level])} />
      {children ?? LEVEL_LABEL[level]}
    </span>
  );
}

export function Stat({ label, value, sub, level, icon }: { label: string; value: ReactNode; sub?: ReactNode; level?: Level; icon?: ReactNode }) {
  const accent: Record<Level, string> = { red: 'border-t-rose-500', yellow: 'border-t-amber-400', green: 'border-t-emerald-500', gray: 'border-t-slate-300' };
  return (
    <div className={cn('rounded-xl border border-t-4 border-slate-200 bg-white p-4 shadow-sm', level ? accent[level] : 'border-t-brand-500')}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-500">{label}</span>
        {icon && <span className="text-slate-400">{icon}</span>}
      </div>
      <div className="mt-1.5 flex items-baseline gap-2">
        <span className="text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">{value}</span>
        {level && <LevelBadge level={level} />}
      </div>
      {sub && <div className="mt-1 text-xs text-slate-500">{sub}</div>}
    </div>
  );
}

export function ProgressBar({ value, marker, className }: { value: number | null; marker?: number; className?: string }) {
  const v = Math.max(0, Math.min(1.2, value ?? 0));
  const color = value == null ? 'bg-slate-300' : value >= 0.95 ? 'bg-emerald-500' : value >= 0.8 ? 'bg-amber-400' : 'bg-rose-500';
  return (
    <div className={cn('relative h-1.5 w-20 overflow-hidden rounded-full bg-slate-200', className)}>
      <div className={cn('h-full rounded-full', color)} style={{ width: `${(v / 1.2) * 100}%` }} />
      {marker != null && (
        <div className="absolute -top-0.5 h-2.5 w-0.5 rounded bg-slate-700" style={{ left: `${(Math.min(marker, 1.2) / 1.2) * 100}%` }} title="Tiến độ thời gian" />
      )}
    </div>
  );
}

/** Ô "Sản phẩm": mã + tên 2 dòng, gọn hơn 2 cột riêng */
export function ProductCell({ code, name, isKey, sub }: { code: string; name: string; isKey?: boolean; sub?: ReactNode }) {
  return (
    <div className="min-w-0" title={name}>
      <div className="flex items-center gap-1.5">
        <span className="font-mono text-xs font-medium text-slate-800">{code}</span>
        {isKey && <span className="rounded bg-violet-100 px-1 text-[10px] font-semibold text-violet-700">KEY</span>}
      </div>
      <div className="truncate text-xs text-slate-500">{name}</div>
      {sub && <div className="text-[11px] text-slate-400">{sub}</div>}
    </div>
  );
}

export function CustomerTag({ name }: { name: string }) {
  return <span className="inline-block rounded-md bg-slate-100 px-1.5 py-0.5 text-xs font-medium text-slate-600">{name}</span>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-xl border border-dashed border-slate-300 bg-white p-12 text-center text-sm text-slate-500">{children}</div>;
}

export function ErrorBox({ error }: { error: unknown }) {
  if (!error) return null;
  return <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error instanceof Error ? error.message : String(error)}</div>;
}

/** % so với chỉ tiêu, tô màu theo mức (dùng cho đánh giá ngày / lũy kế) */
export function RatioPill({ value, level, sub, title }: { value: number | null; level: Level; sub?: ReactNode; title?: string }) {
  const cls: Record<Level, string> = {
    green: 'bg-emerald-100 text-emerald-800',
    yellow: 'bg-amber-100 text-amber-900',
    red: 'bg-rose-100 text-rose-700',
    gray: 'bg-slate-100 text-slate-400',
  };
  return (
    <div className="text-right" title={title}>
      <span className={cn('inline-block min-w-14 rounded-md px-1.5 py-0.5 text-center text-xs font-semibold tabular-nums', cls[level])}>
        {value == null ? '–' : `${Math.round(value * 100)}%`}
      </span>
      {sub && <div className="mt-0.5 text-[11px] text-slate-400">{sub}</div>}
    </div>
  );
}

/**
 * Ô chọn ngày gõ tay được: giữ giá trị tạm trong lúc gõ (trình duyệt trả "" khi ngày chưa đủ),
 * chỉ áp dụng khi ngày hợp lệ (sau 0,6 giây ngừng gõ, khi Enter hoặc khi rời ô).
 */
export function DateInput({
  value,
  onCommit,
  min,
  max,
  className,
}: {
  value: string;
  onCommit: (v: string) => void;
  min?: string;
  max?: string;
  className?: string;
}) {
  const [v, setV] = useState(value);
  const last = useRef(value);
  useEffect(() => {
    setV(value);
    last.current = value;
  }, [value]);
  const valid = (x: string) => /^\d{4}-\d{2}-\d{2}$/.test(x) && (!min || x >= min) && (!max || x <= max);
  const commit = (x: string) => {
    if (valid(x) && x !== last.current) {
      last.current = x;
      onCommit(x);
    }
  };
  useEffect(() => {
    if (!valid(v) || v === last.current) return;
    const t = setTimeout(() => commit(v), 600);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v]);
  return (
    <input
      type="date"
      value={v}
      min={min}
      max={max}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => (valid(v) ? commit(v) : setV(last.current))}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit(v);
      }}
      className={cn(
        'rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-100',
        className,
      )}
    />
  );
}
