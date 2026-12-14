import { db, type Bill, type BillFrequency, type Category, type InstallmentPlan, type Transaction, type TxType, type PayMethod } from './db';
import { splitInstallments, installmentDates } from '@/lib/commitments';
import { SYNC_TABLES, queueDeletion } from '@/sync/engine';
import { DEFAULT_CATEGORIES } from './seed';
import { uid } from '@/lib/utils';
import { toISODate, monthRange } from '@/lib/dates';

/** Crea las categorías por defecto la primera vez que se abre la app. */
export async function ensureSeed() {
  const n = await db.categories.count();
  if (n === 0) await db.categories.bulkPut(DEFAULT_CATEGORIES);
}

export interface TxInput {
  type: TxType;
  amount: number;
  categoryId: string;
  date: string;
  note: string;
  method: PayMethod;
}

export async function addTransaction(input: TxInput) {
  const now = Date.now();
  const tx: Transaction = { id: uid(), ...input, note: input.note.trim(), createdAt: now, updatedAt: now };
  await db.transactions.add(tx);
  return tx;
}

export async function updateTransaction(id: string, input: TxInput) {
  await db.transactions.update(id, { ...input, note: input.note.trim(), updatedAt: Date.now() });
}

export async function deleteTransaction(id: string) {
  const tx = await db.transactions.get(id);
  await db.transactions.delete(id);
  return tx;
}

export async function restoreTransaction(tx: Transaction) {
  await db.transactions.put(tx);
}

export function transactionsInMonth(month: string) {
  const [from, to] = monthRange(month);
  return db.transactions.where('date').between(from, to, true, true).toArray();
}

export function transactionsBetween(from: string, to: string) {
  return db.transactions.where('date').between(from, to, true, true).toArray();
}

// ── Compras en cuotas ──
export interface PlanInput {
  description: string;
  categoryId: string;
  total: number;
  count: number;
  firstDate: string;
  card: string;
}

function planTransactions(plan: InstallmentPlan): Transaction[] {
  const amounts = splitInstallments(plan.total, plan.count);
  const dates = installmentDates(plan.firstDate, plan.count);
  const now = Date.now();
  return amounts.map((amount, i) => ({
    id: uid(),
    type: 'expense',
    amount,
    categoryId: plan.categoryId,
    date: dates[i],
    note: `${plan.description} (${i + 1}/${plan.count})`,
    method: 'credito',
    createdAt: now + i,
    updatedAt: now + i,
    planId: plan.id,
    installment: i + 1,
  }));
}

/** Crea (o reemplaza) una compra en cuotas y genera un movimiento por cada cuota. */
export async function savePlan(input: PlanInput, id?: string) {
  const plan: InstallmentPlan = {
    id: id ?? uid(),
    description: input.description.trim(),
    categoryId: input.categoryId,
    total: input.total,
    count: input.count,
    firstDate: input.firstDate,
    card: input.card.trim(),
    createdAt: Date.now(),
  };
  await db.transaction('rw', db.plans, db.transactions, async () => {
    if (id) await db.transactions.where('planId').equals(id).delete();
    await db.plans.put(plan);
    await db.transactions.bulkAdd(planTransactions(plan));
  });
  return plan;
}

export async function deletePlan(id: string) {
  await db.transaction('rw', db.plans, db.transactions, async () => {
    await db.transactions.where('planId').equals(id).delete();
    await db.plans.delete(id);
  });
}

// ── Cuentas del hogar ──
export interface BillInput {
  name: string;
  categoryId: string;
  amount: number;
  dueDay: number;
  remindDays: number;
  frequency?: BillFrequency;
  dueMonth?: number;
}

export async function saveBill(input: BillInput, id?: string) {
  const data = { ...input, name: input.name.trim() };
  if (id) {
    await db.bills.update(id, data);
    return id;
  }
  const nid = uid();
  await db.bills.add({ id: nid, ...data, active: true, createdAt: Date.now() });
  return nid;
}

/** Desactiva la cuenta: deja de aparecer y de avisar, pero sus pagos quedan en el historial. */
export async function deleteBill(id: string) {
  await db.bills.update(id, { active: false });
}

export async function payBill(bill: Bill, amount: number, date: string, method: PayMethod) {
  return addTransaction({ type: 'expense', amount, categoryId: bill.categoryId, date, note: bill.name, method }).then(async (tx) => {
    await db.transactions.update(tx.id, { billId: bill.id });
    return { ...tx, billId: bill.id };
  });
}

// ── Categorías ──
export async function saveCategory(c: Omit<Category, 'id' | 'order' | 'archived'> & { id?: string }) {
  if (c.id) {
    await db.categories.update(c.id, { name: c.name.trim(), icon: c.icon, color: c.color });
    return c.id;
  }
  const same = await db.categories.where('type').equals(c.type).toArray();
  const id = uid();
  await db.categories.add({
    id,
    name: c.name.trim(),
    icon: c.icon,
    color: c.color,
    type: c.type,
    order: same.length ? Math.max(...same.map((x) => x.order)) + 1 : 0,
    archived: false,
  });
  return id;
}

export async function setCategoryArchived(id: string, archived: boolean) {
  await db.categories.update(id, { archived });
}

// ── Presupuestos ──
export async function setBudget(id: string, amount: number) {
  if (amount > 0) await db.budgets.put({ id, amount });
  else await db.budgets.delete(id);
}

// ── Ajustes ──
export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const s = await db.settings.get(key);
  return (s?.value as T) ?? fallback;
}
export async function setSetting(key: string, value: unknown) {
  await db.settings.put({ key, value });
}

export async function wipeAll() {
  // clear() no dispara los hooks: se anotan los borrados a mano para que también se borren en la nube
  for (const t of SYNC_TABLES) for (const id of await db.table(t).toCollection().primaryKeys()) queueDeletion(db.name, t, String(id));
  await db.transaction('rw', [db.transactions, db.categories, db.budgets, db.settings, db.plans, db.bills], async () => {
    await Promise.all([db.transactions.clear(), db.categories.clear(), db.budgets.clear(), db.settings.clear(), db.plans.clear(), db.bills.clear()]);
  });
  await ensureSeed();
}

// ── Datos de ejemplo (para probar la app o mostrarla en el portafolio) ──
export async function loadDemoData(today = new Date()) {
  let seed = 42;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
  const round = (n: number, step = 100) => Math.round(n / step) * step;
  const txs: Transaction[] = [];
  const add = (d: Date, type: TxType, categoryId: string, amount: number, note: string, method: PayMethod) => {
    if (d > today) return;
    const t = d.getTime();
    txs.push({ id: uid(), type, categoryId, amount: round(amount), date: toISODate(d), note, method, createdAt: t, updatedAt: t });
  };
  for (let m = 5; m >= 0; m--) {
    const y = today.getFullYear();
    const mo = today.getMonth() - m;
    const day = (n: number) => new Date(y, mo, n);
    const days = new Date(y, mo + 1, 0).getDate();
    add(day(1), 'income', 'sueldo', 1_350_000, 'Sueldo', 'transferencia');
    if (rnd() > 0.4) add(day(12), 'income', 'honorarios', 180_000 + rnd() * 220_000, 'Boleta proyecto web', 'transferencia');
    add(day(3), 'expense', 'hogar', 420_000, 'Arriendo', 'transferencia');
    const bill = (d: number, billId: string, amount: number, note: string, method: PayMethod) => {
      // El mes actual deja la luz y el internet sin pagar, para ver los recordatorios
      if (m === 0 && billId !== 'demo-agua') return;
      add(day(d), 'expense', 'cuentas', amount, note, method);
      if (txs[txs.length - 1]?.note === note) txs[txs.length - 1].billId = billId;
    };
    bill(8, 'demo-luz', 28_000 + rnd() * 12_000, 'Luz', 'debito');
    bill(9, 'demo-agua', 14_000 + rnd() * 6_000, 'Agua', 'debito');
    bill(20, 'demo-internet', 24_990, 'Internet hogar', 'credito');
    add(day(5), 'expense', 'suscripciones', 9_990, 'Streaming', 'credito');
    add(day(15), 'expense', 'suscripciones', 5_990, 'Música', 'credito');
    for (let d = 1; d <= days; d++) {
      if (rnd() < 0.3) add(day(d), 'expense', 'supermercado', 8_000 + rnd() * 55_000, pick(['Lider', 'Jumbo', 'Unimarc', 'Santa Isabel', 'Feria']), pick(['debito', 'credito']));
      if (rnd() < 0.45) add(day(d), 'expense', 'transporte', pick([800, 1_600, 1_620, 3_500, 6_200, 9_800]), pick(['Metro', 'Micro', 'Uber', 'Bencina']), pick(['debito', 'efectivo']));
      if (rnd() < 0.22) add(day(d), 'expense', 'comida', 4_500 + rnd() * 18_000, pick(['Almuerzo', 'Completos', 'Sushi delivery', 'Café', 'Pizza']), pick(['debito', 'credito', 'efectivo']));
      if (rnd() < 0.05) add(day(d), 'expense', 'entretencion', 6_000 + rnd() * 25_000, pick(['Cine', 'Juego', 'Concierto', 'Salida']), 'credito');
      if (rnd() < 0.03) add(day(d), 'expense', 'salud', 5_000 + rnd() * 30_000, pick(['Farmacia', 'Consulta']), 'debito');
      if (rnd() < 0.02) add(day(d), 'expense', 'ropa', 15_000 + rnd() * 40_000, pick(['Zapatillas', 'Polerón', 'Jeans']), 'credito');
      if (rnd() < 0.025) add(day(d), 'expense', 'mascotas', 12_000 + rnd() * 20_000, 'Comida perro', 'debito');
    }
  }
  const bills: Bill[] = [
    { id: 'demo-luz', name: 'Luz', categoryId: 'cuentas', amount: 35_000, dueDay: Math.min(28, today.getDate() + 3), remindDays: 2, active: true, createdAt: 0 },
    { id: 'demo-agua', name: 'Agua', categoryId: 'cuentas', amount: 18_000, dueDay: 9, remindDays: 2, active: true, createdAt: 0 },
    { id: 'demo-internet', name: 'Internet hogar', categoryId: 'cuentas', amount: 24_990, dueDay: 20, remindDays: 3, active: true, createdAt: 0 },
  ];
  const first = (monthsAgo: number, d: number) => toISODate(new Date(today.getFullYear(), today.getMonth() - monthsAgo, d));
  const plans: InstallmentPlan[] = [
    { id: 'demo-notebook', description: 'Notebook', categoryId: 'tecnologia', total: 899_990, count: 12, firstDate: first(4, 5), card: 'Visa', createdAt: 0 },
    { id: 'demo-zapatillas', description: 'Zapatillas', categoryId: 'ropa', total: 89_990, count: 3, firstDate: first(1, 15), card: 'Mastercard', createdAt: 0 },
  ];
  await db.transaction('rw', [db.transactions, db.budgets, db.bills, db.plans], async () => {
    await db.transactions.bulkPut(txs);
    await db.bills.bulkPut(bills);
    for (const p of plans) {
      await db.plans.put(p);
      await db.transactions.where('planId').equals(p.id).delete();
      await db.transactions.bulkAdd(planTransactions(p));
    }
    await db.budgets.bulkPut([
      { id: 'total', amount: 1_200_000 },
      { id: 'supermercado', amount: 250_000 },
      { id: 'comida', amount: 80_000 },
      { id: 'transporte', amount: 70_000 },
      { id: 'entretencion', amount: 40_000 },
    ]);
  });
  return txs.length;
}
