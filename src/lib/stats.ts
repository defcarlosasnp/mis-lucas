// Cálculos puros (sin base de datos ni React) para poder probarlos.
import type { Budget, Transaction, TxType } from '@/db/db';

export interface Totals {
  income: number;
  expense: number;
  balance: number;
}

export function totals(txs: Transaction[]): Totals {
  let income = 0;
  let expense = 0;
  for (const t of txs) {
    if (t.type === 'income') income += t.amount;
    else expense += t.amount;
  }
  return { income, expense, balance: income - expense };
}

export interface CategoryTotal {
  categoryId: string;
  total: number;
  count: number;
  share: number; // 0..1 del total del tipo
}

export function byCategory(txs: Transaction[], type: TxType): CategoryTotal[] {
  const map = new Map<string, { total: number; count: number }>();
  let all = 0;
  for (const t of txs) {
    if (t.type !== type) continue;
    const e = map.get(t.categoryId) ?? { total: 0, count: 0 };
    e.total += t.amount;
    e.count++;
    map.set(t.categoryId, e);
    all += t.amount;
  }
  return [...map.entries()]
    .map(([categoryId, e]) => ({ categoryId, ...e, share: all ? e.total / all : 0 }))
    .sort((a, b) => b.total - a.total);
}

/** Totales por mes para una lista de meses 'YYYY-MM'. */
export function byMonth(txs: Transaction[], months: string[]) {
  const out = new Map(months.map((m) => [m, { month: m, income: 0, expense: 0 }]));
  for (const t of txs) {
    const e = out.get(t.date.slice(0, 7));
    if (!e) continue;
    if (t.type === 'income') e.income += t.amount;
    else e.expense += t.amount;
  }
  return months.map((m) => out.get(m)!);
}

export interface DayGroup {
  date: string;
  items: Transaction[];
  income: number;
  expense: number;
}

/** Agrupa por día, del más reciente al más antiguo. */
export function groupByDay(txs: Transaction[]): DayGroup[] {
  const sorted = [...txs].sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1));
  const groups: DayGroup[] = [];
  for (const t of sorted) {
    let g = groups[groups.length - 1];
    if (!g || g.date !== t.date) {
      g = { date: t.date, items: [], income: 0, expense: 0 };
      groups.push(g);
    }
    g.items.push(t);
    if (t.type === 'income') g.income += t.amount;
    else g.expense += t.amount;
  }
  return groups;
}

export type BudgetState = 'ok' | 'warn' | 'over';

export interface BudgetStatus {
  id: string;
  limit: number;
  spent: number;
  remaining: number;
  ratio: number; // gastado / límite
  state: BudgetState;
}

export function budgetState(ratio: number): BudgetState {
  return ratio > 1 ? 'over' : ratio >= 0.8 ? 'warn' : 'ok';
}

export function budgetStatus(budgets: Budget[], txs: Transaction[]): BudgetStatus[] {
  const spentBy = new Map(byCategory(txs, 'expense').map((c) => [c.categoryId, c.total]));
  const totalSpent = totals(txs).expense;
  return budgets.map((b) => {
    const spent = b.id === 'total' ? totalSpent : spentBy.get(b.id) ?? 0;
    const ratio = b.amount ? spent / b.amount : 0;
    return { id: b.id, limit: b.amount, spent, remaining: b.amount - spent, ratio, state: budgetState(ratio) };
  });
}

/**
 * Ritmo del mes: promedio diario, proyección a fin de mes y cuánto se puede gastar
 * por día para no pasarse del presupuesto.
 */
export function pace(spent: number, limit: number | undefined, elapsedDays: number, totalDays: number) {
  const daily = elapsedDays > 0 ? spent / elapsedDays : 0;
  const projected = Math.round(daily * totalDays);
  const daysLeft = Math.max(0, totalDays - elapsedDays);
  // Se cuenta el día de hoy como disponible
  const perDayLeft = limit !== undefined ? Math.max(0, Math.floor((limit - spent) / Math.max(1, daysLeft + 1))) : undefined;
  return { daily: Math.round(daily), projected, daysLeft, perDayLeft };
}

/** Búsqueda sin tildes ni mayúsculas. */
export function normalize(s: string) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}
