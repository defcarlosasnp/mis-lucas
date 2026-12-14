// Textos de las cuentas del hogar (compartidos entre Inicio y Cuentas).
import type { Bill } from '@/db/db';
import type { BillInstance } from './commitments';
import { dayLabel } from './dates';

export const STATUS_LABEL: Record<BillInstance['status'], string> = {
  overdue: 'Vencida',
  today: 'Vence hoy',
  soon: 'Por vencer',
  pending: 'Pendiente',
  paid: 'Pagada',
};
export const STATUS_CLASS: Record<BillInstance['status'], string> = {
  overdue: 'bg-danger-soft text-danger',
  today: 'bg-danger-soft text-danger',
  soon: 'bg-warning-soft text-warning',
  pending: 'bg-surface-2 text-muted',
  paid: 'bg-primary-soft text-primary',
};

export const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

export function frequencyText(b: Bill) {
  const f = b.frequency ?? 'monthly';
  if (f === 'monthly') return `día ${b.dueDay}`;
  const m = MESES[(b.dueMonth ?? 1) - 1].toLowerCase();
  if (f === 'yearly') return `anual, ${b.dueDay} de ${m}`;
  return `semestral, ${b.dueDay} de ${m} y ${MESES[((b.dueMonth ?? 1) + 5) % 12].toLowerCase()}`;
}

export function dueText(i: BillInstance) {
  if (i.status === 'paid') return `Pagada ${dayLabel(i.payment!.date).toLowerCase()}`;
  if (i.daysLeft < 0) return `Venció hace ${-i.daysLeft} día${i.daysLeft === -1 ? '' : 's'}`;
  if (i.daysLeft === 0) return 'Vence hoy';
  if (i.daysLeft === 1) return 'Vence mañana';
  return `Vence en ${i.daysLeft} días`;
}
