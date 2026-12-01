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

const pad2 = (n: number) => String(n).padStart(2, '0');

/** ISO yyyy-mm-dd -> dd/mm/yyyy */
export function isoToDmy(iso: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

/** Chuỗi người dùng gõ (dd/mm/yyyy, ddmmyyyy, d/m/yyyy) -> ISO, hoặc null nếu chưa hợp lệ */
export function dmyToIso(text: string): string | null {
  const t = text.trim();
  let d: number, m: number, y: number;
  const a = t.match(/^(\d{1,2})[/.\-\s](\d{1,2})[/.\-\s](\d{4})$/);
  const b = t.match(/^(\d{2})(\d{2})(\d{4})$/);
  if (a) [d, m, y] = [Number(a[1]), Number(a[2]), Number(a[3])];
  else if (b) [d, m, y] = [Number(b[1]), Number(b[2]), Number(b[3])];
  else return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${pad2(m)}-${pad2(d)}`;
}

/** Tự chèn dấu "/" khi gõ số: 0112 -> 01/12, 01122026 -> 01/12/2026 */
function maskDmy(raw: string) {
  if (/[^\d]/.test(raw.replace(/\//g, ''))) return raw;
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

/**
 * Ô ngày luôn hiển thị dd/mm/yyyy (không phụ thuộc cài đặt ngôn ngữ của Windows/trình duyệt).
 * Gõ tay được (tự chèn "/"), có nút lịch để chọn. Chỉ áp dụng khi ngày hợp lệ:
 * sau 0,6 giây ngừng gõ, khi Enter hoặc khi rời ô.
 */
export function DateInput({
  value,
  onCommit,
  min,
  max,
  className,
  allowEmpty,
}: {
  value: string;
  onCommit: (v: string) => void;
  min?: string;
  max?: string;
  className?: string;
  /** Cho phép xóa trống (commit "") */
  allowEmpty?: boolean;
}) {
  const [text, setText] = useState(isoToDmy(value));
  const last = useRef(value);
  const picker = useRef<HTMLInputElement>(null);
  useEffect(() => {
    setText(isoToDmy(value));
    last.current = value;
  }, [value]);

  const parse = (t: string): string | null => {
    if (allowEmpty && t.trim() === '') return '';
    const iso = dmyToIso(t);
    if (!iso) return null;
    if ((min && iso < min) || (max && iso > max)) return null;
    return iso;
  };
  const commit = (t: string) => {
    const iso = parse(t);
    if (iso == null) return false;
    if (iso !== last.current) {
      last.current = iso;
      onCommit(iso);
    }
    setText(isoToDmy(iso));
    return true;
  };
  useEffect(() => {
    const iso = parse(text);
    if (iso == null || iso === last.current) return;
    const t = setTimeout(() => commit(text), 600);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  const invalid = text !== '' && parse(text) == null && text.replace(/\D/g, '').length >= 8;

  return (
    <span
      className={cn(
        'relative inline-flex items-center rounded-lg border bg-white transition focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-100',
        invalid ? 'border-rose-400' : 'border-slate-300',
        className,
      )}
    >
      <input
        type="text"
        inputMode="numeric"
        placeholder="dd/mm/yyyy"
        value={text}
        onChange={(e) => setText(maskDmy(e.target.value))}
        onBlur={() => {
          if (!commit(text)) setText(isoToDmy(last.current));
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit(text);
          if (e.key === 'Escape') setText(isoToDmy(last.current));
        }}
        onFocus={(e) => e.target.select()}
        className="w-[6.5rem] bg-transparent py-1 pr-1 pl-2 text-sm tabular-nums outline-none"
        title={invalid ? 'Ngày không hợp lệ hoặc ngoài phạm vi' : 'Định dạng dd/mm/yyyy'}
      />
      <button
        type="button"
        tabIndex={-1}
        className="px-1.5 text-slate-400 hover:text-brand-600"
        title="Chọn trên lịch"
        onClick={() => {
          const el = picker.current;
          if (!el) return;
          el.value = parse(text) || last.current || '';
          try {
            el.showPicker();
          } catch {
            el.focus();
          }
        }}
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="4" width="18" height="18" rx="2" />
          <path d="M16 2v4M8 2v4M3 10h18" />
        </svg>
      </button>
      {/* Lịch của trình duyệt, ẩn đi — chỉ dùng để chọn bằng chuột */}
      <input
        ref={picker}
        type="date"
        tabIndex={-1}
        aria-hidden
        min={min}
        max={max}
        className="pointer-events-none absolute right-0 bottom-0 h-0 w-0 opacity-0"
        onChange={(e) => e.target.value && commit(isoToDmy(e.target.value))}
      />
    </span>
  );
}

/** Ô tháng luôn hiển thị mm/yyyy. value dạng "2026-12". */
export function MonthInput({ value, onChange, className }: { value: string; onChange: (v: string) => void; className?: string }) {
  const [y, m] = value ? value.split('-').map(Number) : [new Date().getFullYear(), new Date().getMonth() + 1];
  const years = Array.from({ length: 6 }, (_, i) => new Date().getFullYear() - 2 + i);
  if (!years.includes(y)) years.push(y);
  const sel = 'rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100';
  return (
    <span className={cn('inline-flex items-center gap-1', className)}>
      <select className={sel} value={m} onChange={(e) => onChange(`${y}-${pad2(Number(e.target.value))}`)} aria-label="Tháng">
        {Array.from({ length: 12 }, (_, i) => (
          <option key={i + 1} value={i + 1}>
            Tháng {pad2(i + 1)}
          </option>
        ))}
      </select>
      <span className="text-slate-400">/</span>
      <select className={sel} value={y} onChange={(e) => onChange(`${e.target.value}-${pad2(m)}`)} aria-label="Năm">
        {years.sort().map((yy) => (
          <option key={yy} value={yy}>
            {yy}
          </option>
        ))}
      </select>
    </span>
  );
}
