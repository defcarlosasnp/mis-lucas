import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { db } from './db';
import {
  ensureSeed, addTransaction, updateTransaction, deleteTransaction, restoreTransaction,
  transactionsInMonth, saveCategory, setBudget, loadDemoData, wipeAll,
} from './repo';

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe('base de datos local', () => {
  it('crea las categorías por defecto una sola vez', async () => {
    await ensureSeed();
    await ensureSeed();
    const cats = await db.categories.toArray();
    expect(cats.length).toBe(19);
    expect(cats.filter((c) => c.type === 'income').length).toBe(5);
  });

  it('agrega, edita, borra y restaura movimientos', async () => {
    const t = await addTransaction({ type: 'expense', amount: 5000, categoryId: 'comida', date: '2026-12-10', note: '  Café ', method: 'debito' });
    expect(t.note).toBe('Café');
    await updateTransaction(t.id, { type: 'expense', amount: 6000, categoryId: 'comida', date: '2026-12-11', note: 'Café', method: 'efectivo' });
    expect((await db.transactions.get(t.id))?.amount).toBe(6000);
    const removed = await deleteTransaction(t.id);
    expect(await db.transactions.count()).toBe(0);
    await restoreTransaction(removed!);
    expect(await db.transactions.count()).toBe(1);
  });

  it('filtra por mes incluyendo el primer y el último día', async () => {
    for (const date of ['2026-11-30', '2026-12-01', '2026-12-31', '2027-01-01']) {
      await addTransaction({ type: 'expense', amount: 1, categoryId: 'x', date, note: '', method: 'debito' });
    }
    const dec = await transactionsInMonth('2026-12');
    expect(dec.map((t) => t.date).sort()).toEqual(['2026-12-01', '2026-12-31']);
  });

  it('categorías nuevas van al final de su tipo', async () => {
    await ensureSeed();
    const id = await saveCategory({ name: ' Gimnasio ', type: 'expense', icon: 'heart', color: '#ff0000' });
    const c = await db.categories.get(id);
    expect(c?.name).toBe('Gimnasio');
    expect(c?.order).toBe(14);
  });

  it('presupuesto en 0 se elimina', async () => {
    await setBudget('total', 100_000);
    expect(await db.budgets.get('total')).toMatchObject({ id: 'total', amount: 100_000 });
    await setBudget('total', 0);
    expect(await db.budgets.get('total')).toBeUndefined();
  });

  it('datos de ejemplo y borrado total', async () => {
    await ensureSeed();
    const n = await loadDemoData(new Date(2026, 11, 14));
    expect(n).toBeGreaterThan(100);
    expect(await db.transactions.where('date').above('2026-12-14').filter((t) => !t.planId).count()).toBe(0); // solo las cuotas van a futuro
    await wipeAll();
    expect(await db.transactions.count()).toBe(0);
    expect(await db.categories.count()).toBe(19);
  });
});
