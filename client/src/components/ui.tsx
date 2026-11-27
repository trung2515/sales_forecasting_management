import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react';
import type { Level } from '../../../shared/types';
import { LEVEL_LABEL } from '../../../shared/calc';
import { cn } from '../lib/format';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

export function Button({ variant = 'primary', className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  const v: Record<Variant, string> = {
    primary: 'bg-sky-700 text-white hover:bg-sky-800 disabled:bg-sky-300',
    secondary: 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-50',
    ghost: 'text-slate-600 hover:bg-slate-100',
    danger: 'bg-rose-600 text-white hover:bg-rose-700',
  };
  return (
    <button
      {...p}
      className={cn('inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition disabled:cursor-not-allowed', v[variant], className)}
    />
  );
}

export function Card({ title, actions, children, className }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn('rounded-lg border border-slate-200 bg-white shadow-sm', className)}>
      {(title || actions) && (
        <header className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5">
          <h2 className="text-sm font-semibold text-slate-700">{title}</h2>
          <div className="flex items-center gap-2">{actions}</div>
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function Input({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...p}
      className={cn('rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100', className)}
    />
  );
}

export function Select({ className, ...p }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...p}
      className={cn('rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm outline-none focus:border-sky-500', className)}
    />
  );
}

const levelCls: Record<Level, string> = {
  red: 'bg-rose-100 text-rose-700 ring-rose-200',
  yellow: 'bg-amber-100 text-amber-800 ring-amber-200',
  green: 'bg-emerald-100 text-emerald-700 ring-emerald-200',
  gray: 'bg-slate-100 text-slate-500 ring-slate-200',
};

export function LevelBadge({ level, children }: { level: Level; children?: ReactNode }) {
  return (
    <span className={cn('inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset', levelCls[level])}>
      {children ?? LEVEL_LABEL[level]}
    </span>
  );
}

export function Stat({ label, value, sub, level }: { label: string; value: ReactNode; sub?: ReactNode; level?: Level }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between text-xs font-medium text-slate-500">
        {label}
        {level && <LevelBadge level={level} />}
      </div>
      <div className="mt-1 text-2xl font-semibold tabular-nums text-slate-800">{value}</div>
      {sub && <div className="mt-1 text-xs text-slate-500">{sub}</div>}
    </div>
  );
}

export function ProgressBar({ value, marker }: { value: number | null; marker?: number }) {
  const v = Math.max(0, Math.min(1.2, value ?? 0));
  const color = value == null ? 'bg-slate-300' : value >= 0.95 ? 'bg-emerald-500' : value >= 0.8 ? 'bg-amber-400' : 'bg-rose-500';
  return (
    <div className="relative h-2 w-24 overflow-hidden rounded-full bg-slate-200">
      <div className={cn('h-full', color)} style={{ width: `${(v / 1.2) * 100}%` }} />
      {marker != null && <div className="absolute top-0 h-full w-0.5 bg-slate-700" style={{ left: `${(Math.min(marker, 1.2) / 1.2) * 100}%` }} />}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">{children}</div>;
}

export function ErrorBox({ error }: { error: unknown }) {
  if (!error) return null;
  return <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error instanceof Error ? error.message : String(error)}</div>;
}
