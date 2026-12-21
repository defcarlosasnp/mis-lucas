import { describe, it, expect } from 'vitest';
import { totals, byCategory, byMonth, groupByDay, budgetStatus, pace, budgetState, normalize } from './stats';
import { formatCLP, parseCLP, formatCompact } from './money';
import { shiftMonth, monthRange, defaultDateFor, dayLabel, monthProgress } from './dates';
import type { Transaction } from '@/db/db';

let n = 0;
const tx = (p: Partial<Transaction>): Transaction => ({
  id: String(n++),
  type: 'expense',
  amount: 1000,
  categoryId: 'comida',
  date: '2026-12-10',
  note: '',
  method: 'debito',
  createdAt: n,
  updatedAt: n,
  ...p,
});

describe('dinero', () => {
  it('formatea pesos chilenos sin decimales', () => {
    expect(formatCLP(12500)).toBe('$12.500');
    expect(formatCLP(1350000)).toBe('$1.350.000');
    expect(formatCLP(0)).toBe('$0');
    expect(formatCLP(-12500)).toBe('−$12.500');
  });
  it('lee montos escritos de varias formas', () => {
    expect(parseCLP('12.500')).toBe(12500);
    expect(parseCLP('$ 1.350.000')).toBe(1350000);
    expect(parseCLP('abc')).toBe(0);
  });
  it('formato compacto para gráficos', () => {
    expect(formatCompact(1_250_000)).toBe('$1,3M');
    expect(formatCompact(45_000)).toBe('$45k');
    expect(formatCompact(800)).toBe('$800');
  });
});

describe('fechas', () => {
  it('mueve meses cruzando el año', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
  });
  it('rango del mes, incluido febrero bisiesto', () => {
    expect(monthRange('2028-02')).toEqual(['2028-02-01', '2028-02-29']);
    expect(monthRange('2026-11')).toEqual(['2026-11-01', '2026-11-30']);
  });
  it('fecha inicial de un movimiento nuevo según el mes visible', () => {
    expect(defaultDateFor('2026-12', '2026-12-21')).toBe('2026-12-21');
    expect(defaultDateFor('2027-01', '2026-12-21')).toBe('2027-01-01');
    expect(defaultDateFor('2026-11', '2026-12-21')).toBe('2026-11-30');
  });
  it('etiquetas de día', () => {
    const today = new Date(2026, 11, 14);
    expect(dayLabel('2026-12-14', today)).toBe('Hoy');
    expect(dayLabel('2026-12-13', today)).toBe('Ayer');
    expect(dayLabel('2026-12-01', today)).toBe('Martes 1 de diciembre');
  });
  it('progreso del mes', () => {
    const today = new Date(2026, 11, 14);
    expect(monthProgress('2026-12', today)).toEqual({ elapsed: 14, total: 31, current: true });
    expect(monthProgress('2026-11', today)).toEqual({ elapsed: 30, total: 30, current: false });
    expect(monthProgress('2027-01', today).elapsed).toBe(0);
  });
});

describe('estadísticas', () => {
  const list = [
    tx({ type: 'income', amount: 1_000_000, categoryId: 'sueldo', date: '2026-12-01' }),
    tx({ amount: 30_000, categoryId: 'super', date: '2026-12-02' }),
    tx({ amount: 10_000, categoryId: 'comida', date: '2026-12-02' }),
    tx({ amount: 60_000, categoryId: 'super', date: '2026-11-20' }),
  ];

  it('totales y saldo', () => {
    expect(totals(list)).toEqual({ income: 1_000_000, expense: 100_000, balance: 900_000 });
  });
  it('gasto por categoría, ordenado y con porcentaje', () => {
    const r = byCategory(list, 'expense');
    expect(r[0]).toMatchObject({ categoryId: 'super', total: 90_000, count: 2 });
    expect(r[0].share).toBeCloseTo(0.9);
    expect(r[1].categoryId).toBe('comida');
  });
  it('totales por mes', () => {
    expect(byMonth(list, ['2026-11', '2026-12'])).toEqual([
      { month: '2026-11', income: 0, expense: 60_000 },
      { month: '2026-12', income: 1_000_000, expense: 40_000 },
    ]);
  });
  it('agrupa por día, del más reciente al más antiguo', () => {
    const g = groupByDay(list);
    expect(g.map((d) => d.date)).toEqual(['2026-12-02', '2026-12-01', '2026-11-20']);
    expect(g[0].expense).toBe(40_000);
  });
  it('estado de presupuestos', () => {
    const r = budgetStatus(
      [
        { id: 'total', amount: 120_000 },
        { id: 'super', amount: 80_000 },
        { id: 'comida', amount: 50_000 },
      ],
      list,
    );
    expect(r[0]).toMatchObject({ spent: 100_000, state: 'warn' });
    expect(r[1]).toMatchObject({ spent: 90_000, state: 'over', remaining: -10_000 });
    expect(r[2]).toMatchObject({ spent: 10_000, state: 'ok' });
    expect(budgetState(0.8)).toBe('warn');
  });
  it('ritmo y proyección del mes', () => {
    const p = pace(140_000, 300_000, 14, 31);
    expect(p.daily).toBe(10_000);
    expect(p.projected).toBe(310_000);
    expect(p.daysLeft).toBe(17);
    expect(p.perDayLeft).toBe(Math.floor(160_000 / 18));
  });
  it('búsqueda sin tildes', () => {
    expect(normalize('Educación')).toBe('educacion');
  });
});
