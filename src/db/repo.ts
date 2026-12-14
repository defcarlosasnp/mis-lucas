import { db, type Category, type Transaction, type TxType, type PayMethod } from './db';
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
  await db.transaction('rw', db.transactions, db.categories, db.budgets, db.settings, async () => {
    await Promise.all([db.transactions.clear(), db.categories.clear(), db.budgets.clear(), db.settings.clear()]);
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
    add(day(8), 'expense', 'cuentas', 28_000 + rnd() * 12_000, 'Luz', 'debito');
    add(day(9), 'expense', 'cuentas', 14_000 + rnd() * 6_000, 'Agua', 'debito');
    add(day(10), 'expense', 'cuentas', 24_990, 'Internet hogar', 'credito');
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
  await db.transaction('rw', db.transactions, db.budgets, async () => {
    await db.transactions.bulkPut(txs);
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
