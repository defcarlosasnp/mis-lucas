import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import ExcelJS from 'exceljs';
import { MisLucasDB, type Transaction } from '@/db/db';
import { createBackup, parseBackup, restoreBackup, backupSummary } from './backup';
import { buildWorkbook, workbookBlob, excelFileName } from './excel';
import { DEFAULT_CATEGORIES } from '@/db/seed';

const tx = (id: string, amount: number, extra: Partial<Transaction> = {}): Transaction => ({
  id, type: 'expense', amount, categoryId: 'comida', date: '2026-12-10', note: `Gasto ${id}`, method: 'debito', createdAt: 1, updatedAt: 1, ...extra,
});
const wait = (ms = 5) => new Promise((r) => setTimeout(r, ms));

let a: MisLucasDB;
beforeEach(async () => {
  a = new MisLucasDB(`respaldo-${Math.random()}`);
  await a.open();
});

describe('respaldo', () => {
  it('ida y vuelta: exportar, validar y resumir', async () => {
    await a.categories.bulkAdd(DEFAULT_CATEGORIES);
    await a.transactions.bulkAdd([tx('t1', 1000), tx('t2', 2000)]);
    const b = await createBackup(a);
    const parsed = parseBackup(JSON.stringify(b));
    expect(backupSummary(parsed)).toMatchObject({ movimientos: 2, categorias: 19 });
  });

  it('rechaza archivos que no son respaldos', () => {
    expect(() => parseBackup('hola')).toThrow('no es JSON');
    expect(() => parseBackup('{"app":"otra"}')).toThrow('no es un respaldo de Mis Lucas');
    expect(() => parseBackup(JSON.stringify({ app: 'mis-lucas', version: 99, tables: {} }))).toThrow('más nueva');
    expect(() => parseBackup(JSON.stringify({ app: 'mis-lucas', version: 1, exportedAt: '', tables: { transactions: [{ id: 'x', amount: 'mil' }] } }))).toThrow('dañados');
  });

  it('reemplazar: deja los datos exactamente como en el respaldo', async () => {
    await a.transactions.bulkAdd([tx('t1', 1000), tx('t2', 2000)]);
    const b = await createBackup(a);
    await a.transactions.update('t1', { amount: 9999 });
    await a.transactions.add(tx('t3', 3000));
    const r = await restoreBackup(a, b, 'replace');
    expect(r).toMatchObject({ removed: 1, updated: 2 });
    expect((await a.transactions.toArray()).map((t) => [t.id, t.amount]).sort()).toEqual([['t1', 1000], ['t2', 2000]]);
  });

  it('combinar: agrega lo que falta y no pisa cambios locales más nuevos', async () => {
    await a.transactions.bulkAdd([tx('t1', 1000), tx('t2', 2000)]);
    const b = await createBackup(a);
    await wait();
    await a.transactions.update('t1', { amount: 1500 }); // más nuevo que el respaldo
    await a.transactions.delete('t2');
    await a.transactions.add(tx('t3', 3000));
    const r = await restoreBackup(a, b, 'merge');
    expect(r).toMatchObject({ added: 1, kept: 1, removed: 0 });
    expect((await a.transactions.toArray()).map((t) => [t.id, t.amount]).sort()).toEqual([['t1', 1500], ['t2', 2000], ['t3', 3000]]);
  });
});

describe('Excel', () => {
  it('genera las hojas con montos, fórmulas y formato de pesos', async () => {
    const txs = [
      tx('t1', 12500, { date: '2026-12-01', note: 'Lider', categoryId: 'supermercado' }),
      tx('t2', 1_350_000, { type: 'income', categoryId: 'sueldo', date: '2026-12-01', note: 'Sueldo', method: 'transferencia' }),
      tx('t3', 50_000, { date: '2026-12-05', planId: 'p1', installment: 1, note: 'TV (1/6)', method: 'credito', categoryId: 'tecnologia' }),
    ];
    const wb = await buildWorkbook({
      txs,
      allTxs: txs,
      categories: DEFAULT_CATEGORIES,
      plans: [{ id: 'p1', description: 'TV', categoryId: 'tecnologia', total: 300_000, count: 6, firstDate: '2026-12-05', card: 'Visa', createdAt: 0 }],
      bills: [{ id: 'b1', name: 'Permiso de circulación', categoryId: 'transporte', amount: 145_000, dueDay: 31, remindDays: 15, active: true, createdAt: 0, frequency: 'yearly', dueMonth: 3 }],
      from: '2026-12-01',
      to: '2026-12-31',
      title: 'Diciembre 2026',
    });
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Movimientos', 'Resumen mensual', 'Por categoría', 'Cuotas', 'Cuentas']);

    // Volver a leer el archivo generado, como lo haría Excel
    const blob = await workbookBlob(wb);
    const back = new ExcelJS.Workbook();
    await back.xlsx.load(await blob.arrayBuffer());
    const mv = back.getWorksheet('Movimientos')!;
    expect(mv.getRow(2).getCell(4).value).toBe('Lider');
    expect(mv.getRow(2).getCell(7).value).toBe(12500);
    expect(mv.getRow(2).getCell(7).numFmt).toContain('$');
    expect(mv.getRow(4).getCell(8).value).toBe('Cuota 1/6');
    expect((mv.getRow(5).getCell(7).value as { formula: string }).formula).toBe('SUM(G2:G4)');
    const rs = back.getWorksheet('Resumen mensual')!;
    expect(rs.getRow(2).getCell(1).value).toBe('Diciembre 2026');
    expect(rs.getRow(2).getCell(2).value).toBe(1_350_000);
    expect(back.getWorksheet('Cuentas')!.getRow(2).getCell(2).value).toBe('Anual');
  });

  it('nombre de archivo sin tildes ni espacios', () => {
    expect(excelFileName('Año 2026')).toBe('mis-lucas-ano-2026.xlsx');
  });
});
