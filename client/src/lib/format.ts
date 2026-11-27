export const nf = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 });

export function n(v: number | null | undefined) {
  if (v == null || Number.isNaN(v)) return '–';
  return nf.format(Math.round(v));
}

export function pct(v: number | null | undefined, digits = 0) {
  if (v == null || !Number.isFinite(v)) return '–';
  return `${(v * 100).toFixed(digits)}%`;
}

/** Tiền: hiển thị theo triệu / tỷ */
export function money(v: number | null | undefined) {
  if (v == null) return '–';
  if (Math.abs(v) >= 1e9) return `${(v / 1e9).toFixed(2)} tỷ`;
  if (Math.abs(v) >= 1e6) return `${(v / 1e6).toFixed(1)} tr`;
  return nf.format(Math.round(v));
}

export function dmy(iso: string | null | undefined) {
  if (!iso) return '–';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

export function dm(iso: string | null | undefined) {
  if (!iso) return '–';
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
}

/** "1.200" / "1,200" / "1200" -> 1200 ; "" -> null */
export function parseNum(s: string): number | null {
  const t = s.trim();
  if (!t) return null;
  const neg = t.startsWith('-');
  const digits = t.replace(/[^\d]/g, '');
  if (!digits) return null;
  return (neg ? -1 : 1) * Number(digits);
}

export function cn(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(' ');
}
