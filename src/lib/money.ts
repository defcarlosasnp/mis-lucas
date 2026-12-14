// Montos en pesos chilenos: siempre enteros (el CLP no usa decimales).

const fmt = new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 });
const num = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 0 });

/** 12500 → "$12.500" */
export function formatCLP(n: number) {
  const v = Math.round(n);
  return v < 0 ? `−${fmt.format(-v)}` : fmt.format(v);
}

/** 12500 → "12.500" (sin símbolo, para campos de texto) */
export function formatNumber(n: number) {
  return num.format(Math.round(n));
}

/** "12.500", "$ 12500", "12,500" → 12500. Devuelve 0 si no hay dígitos. */
export function parseCLP(text: string) {
  const digits = text.replace(/[^\d]/g, '');
  if (!digits) return 0;
  return Math.min(Number(digits), 999_999_999_999);
}

/** Formato compacto para gráficos: 1.250.000 → "$1,3M", 45.000 → "$45k" */
export function formatCompact(n: number) {
  const a = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (a >= 1_000_000) return `${sign}$${(a / 1_000_000).toLocaleString('es-CL', { maximumFractionDigits: 1 })}M`;
  if (a >= 1_000) return `${sign}$${Math.round(a / 1_000)}k`;
  return `${sign}$${a}`;
}
