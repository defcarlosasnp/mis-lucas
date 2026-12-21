import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import { db, type Category } from '@/db/db';
import { transactionsInMonth, transactionsBetween } from '@/db/repo';
import { shiftMonth, monthRange } from '@/lib/dates';

/** Categorías (todas, incluidas las archivadas) y un mapa por id. */
export function useCategories() {
  const list = useLiveQuery(() => db.categories.orderBy('order').toArray(), [], undefined);
  const byId = useMemo(() => new Map((list ?? []).map((c) => [c.id, c] as [string, Category])), [list]);
  return { list: list ?? [], byId, loading: list === undefined };
}

export function useMonthTransactions(month: string) {
  return useLiveQuery(() => transactionsInMonth(month), [month]);
}

/** Movimientos de los últimos n meses terminando en `month` (para el gráfico de barras). */
export function useLastMonths(month: string, n: number) {
  const months = useMemo(() => Array.from({ length: n }, (_, i) => shiftMonth(month, i - n + 1)), [month, n]);
  const txs = useLiveQuery(() => transactionsBetween(monthRange(months[0])[0], monthRange(month)[1]), [month, n]);
  return { months, txs };
}

/** ¿Hay algún movimiento registrado, de cualquier mes? */
export function useHasTransactions() {
  return useLiveQuery(async () => (await db.transactions.count()) > 0, []);
}

export function useBudgets() {
  return useLiveQuery(() => db.budgets.toArray(), [], undefined);
}

export function useAllTransactions() {
  return useLiveQuery(() => db.transactions.orderBy('date').reverse().toArray(), []);
}

export function useBills() {
  return useLiveQuery(() => db.bills.toArray(), []);
}

export function usePlans() {
  return useLiveQuery(() => db.plans.orderBy('createdAt').reverse().toArray(), []);
}

/** Todas las cuotas (movimientos con planId). */
export function usePlanTransactions() {
  return useLiveQuery(() => db.transactions.where('planId').above('').toArray(), []);
}
