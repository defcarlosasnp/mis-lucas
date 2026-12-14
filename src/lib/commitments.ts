// Cuotas, cuentas del hogar y proyección del mes: funciones puras (probadas en commitments.test.ts).
import { addMonths, differenceInCalendarDays, getDaysInMonth, parseISO } from 'date-fns';
import type { Bill, InstallmentPlan, Transaction } from '@/db/db';
import { toISODate } from './dates';

/** Reparte el total en cuotas enteras; el resto de la división va en la primera cuota. */
export function splitInstallments(total: number, count: number): number[] {
  const n = Math.max(1, Math.floor(count));
  const base = Math.floor(total / n);
  const out = Array.from({ length: n }, () => base);
  out[0] += total - base * n;
  return out;
}

/** Fechas de cada cuota: mismo día cada mes (31 de enero → 28/29 de febrero). */
export function installmentDates(firstDate: string, count: number): string[] {
  const d = parseISO(firstDate);
  return Array.from({ length: count }, (_, i) => toISODate(addMonths(d, i)));
}

export interface PlanProgress {
  paid: number; // cuotas cuya fecha ya pasó (o es hoy)
  count: number;
  paidAmount: number;
  remaining: number;
  next?: Transaction; // próxima cuota por pagar
  done: boolean;
}

export function planProgress(plan: InstallmentPlan, planTxs: Transaction[], today: string): PlanProgress {
  const sorted = [...planTxs].sort((a, b) => (a.installment ?? 0) - (b.installment ?? 0));
  const paidTxs = sorted.filter((t) => t.date <= today);
  const paidAmount = paidTxs.reduce((s, t) => s + t.amount, 0);
  const total = sorted.reduce((s, t) => s + t.amount, 0);
  return {
    paid: paidTxs.length,
    count: plan.count,
    paidAmount,
    remaining: total - paidAmount,
    next: sorted.find((t) => t.date > today),
    done: paidTxs.length >= sorted.length,
  };
}

/** Suma de cuotas por mes ('YYYY-MM'): lo ya comprometido para los próximos meses. */
export function commitmentsByMonth(txs: Transaction[], months: string[]) {
  const map = new Map(months.map((m) => [m, 0]));
  for (const t of txs) {
    if (!t.planId) continue;
    const m = t.date.slice(0, 7);
    if (map.has(m)) map.set(m, map.get(m)! + t.amount);
  }
  return months.map((m) => ({ month: m, amount: map.get(m)! }));
}

// ── Cuentas del hogar ──

/** Vencimiento de la cuenta en un mes (el día 31 se ajusta al último día del mes). */
export function billDueDate(bill: Pick<Bill, 'dueDay'>, month: string) {
  const days = getDaysInMonth(parseISO(`${month}-01`));
  return `${month}-${String(Math.min(bill.dueDay, days)).padStart(2, '0')}`;
}

/** ¿La cuenta vence en este mes? Mensual: siempre; anual: su mes; semestral: su mes y 6 meses después. */
export function billOccursIn(bill: Pick<Bill, 'frequency' | 'dueMonth'>, month: string) {
  const f = bill.frequency ?? 'monthly';
  if (f === 'monthly') return true;
  const m = Number(month.slice(5, 7));
  const d = bill.dueMonth ?? 1;
  if (f === 'yearly') return m === d;
  return m === d || m === ((d + 5) % 12) + 1;
}

/** Próximo mes ('YYYY-MM') en que vence la cuenta, desde `fromMonth` inclusive. */
export function nextOccurrence(bill: Pick<Bill, 'frequency' | 'dueMonth'>, fromMonth: string) {
  let m = fromMonth;
  for (let i = 0; i < 13; i++) {
    if (billOccursIn(bill, m)) return m;
    m = shiftMonthKey(m, 1);
  }
  return fromMonth;
}

function shiftMonthKey(month: string, delta: number) {
  const [y, mo] = month.split('-').map(Number);
  const d = new Date(y, mo - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export type BillStatus = 'paid' | 'overdue' | 'today' | 'soon' | 'pending';

export interface BillInstance {
  bill: Bill;
  due: string;
  daysLeft: number; // negativo si ya venció
  status: BillStatus;
  payment?: Transaction;
}

export function billInstances(bills: Bill[], monthTxs: Transaction[], month: string, today: string, soonDays = 5): BillInstance[] {
  const paidBy = new Map<string, Transaction>();
  for (const t of monthTxs) if (t.billId) paidBy.set(t.billId, t);
  return bills
    .filter((b) => b.active && billOccursIn(b, month))
    .map((bill) => {
      const due = billDueDate(bill, month);
      const daysLeft = differenceInCalendarDays(parseISO(due), parseISO(today));
      const payment = paidBy.get(bill.id);
      let status: BillStatus = 'pending';
      if (payment) status = 'paid';
      else if (daysLeft < 0) status = 'overdue';
      else if (daysLeft === 0) status = 'today';
      else if (daysLeft <= Math.max(soonDays, bill.remindDays)) status = 'soon';
      return { bill, due, daysLeft, status, payment };
    })
    .sort((a, b) => order(a.status) - order(b.status) || a.due.localeCompare(b.due));
}
const order = (s: BillStatus) => ({ overdue: 0, today: 1, soon: 2, pending: 3, paid: 4 })[s];

/**
 * Proyección a fin de mes separando lo fijo de lo variable:
 * gasto variable al ritmo actual + cuotas y cuentas (pagadas o por pagar) del mes.
 */
export function projectMonth(monthTxs: Transaction[], instances: BillInstance[], elapsed: number, totalDays: number, today: string) {
  let variableToDate = 0;
  let variableFuture = 0;
  let fixed = 0;
  for (const t of monthTxs) {
    if (t.type !== 'expense') continue;
    if (t.planId || t.billId) fixed += t.amount;
    else if (t.date <= today) variableToDate += t.amount;
    else variableFuture += t.amount;
  }
  const pendingBills = instances.filter((i) => i.status !== 'paid').reduce((s, i) => s + i.bill.amount, 0);
  const daily = elapsed > 0 ? variableToDate / elapsed : 0;
  const daysLeft = Math.max(0, totalDays - elapsed);
  const projected = Math.round(variableToDate + variableFuture + daily * daysLeft + fixed + pendingBills);
  return { projected, daily: Math.round(daily), fixed: fixed + pendingBills, pendingBills };
}

/**
 * Cuentas por pagar pronto, mirando este mes y el siguiente: aparecen con la anticipación
 * configurada en cada cuenta (mínimo `horizon` días).
 */
export function upcomingBills(bills: Bill[], thisMonthTxs: Transaction[], nextMonthTxs: Transaction[], today: string, horizon = 7) {
  const m0 = today.slice(0, 7);
  const m1 = shiftMonthKey(m0, 1);
  return [...billInstances(bills, thisMonthTxs, m0, today), ...billInstances(bills, nextMonthTxs, m1, today)]
    .filter((i) => i.status !== 'paid' && i.daysLeft <= Math.max(horizon, i.bill.remindDays))
    .sort((a, b) => a.daysLeft - b.daysLeft);
}
