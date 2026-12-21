import { addMonths, format, parseISO, getDaysInMonth, isSameMonth } from 'date-fns';
import { es } from 'date-fns/locale';

/** Fechas guardadas como texto local 'YYYY-MM-DD'; meses como 'YYYY-MM'. */
export const toISODate = (d: Date) => format(d, 'yyyy-MM-dd');
export const todayISO = () => toISODate(new Date());
export const monthKey = (d: Date | string) => (typeof d === 'string' ? d.slice(0, 7) : format(d, 'yyyy-MM'));
export const currentMonth = () => monthKey(new Date());

export function shiftMonth(month: string, delta: number) {
  return monthKey(addMonths(parseISO(`${month}-01`), delta));
}

export function monthRange(month: string): [string, string] {
  const d = parseISO(`${month}-01`);
  return [`${month}-01`, `${month}-${String(getDaysInMonth(d)).padStart(2, '0')}`];
}

/**
 * Fecha inicial de un movimiento nuevo según el mes que se está mirando:
 * hoy en el mes actual, el día 1 en un mes futuro y el último día en uno pasado.
 */
export function defaultDateFor(month: string, today = todayISO()) {
  const current = monthKey(today);
  if (month === current) return today;
  const [first, last] = monthRange(month);
  return month > current ? first : last;
}

export function monthLabel(month: string, withYear = true) {
  const s = format(parseISO(`${month}-01`), withYear ? 'MMMM yyyy' : 'MMM', { locale: es });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** "Hoy", "Ayer" o "lunes 14 de diciembre" */
export function dayLabel(iso: string, today = new Date()) {
  const t = toISODate(today);
  const y = toISODate(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1));
  if (iso === t) return 'Hoy';
  if (iso === y) return 'Ayer';
  const s = format(parseISO(iso), "EEEE d 'de' MMMM", { locale: es });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Días transcurridos y totales del mes (para promedios y proyección). */
export function monthProgress(month: string, today = new Date()) {
  const d = parseISO(`${month}-01`);
  const total = getDaysInMonth(d);
  if (isSameMonth(d, today)) return { elapsed: today.getDate(), total, current: true };
  return { elapsed: d < today ? total : 0, total, current: false };
}
