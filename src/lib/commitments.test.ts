import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { splitInstallments, installmentDates, planProgress, commitmentsByMonth, billDueDate, billInstances, projectMonth, billOccursIn, nextOccurrence, upcomingBills } from './commitments';
import { parseIndicadores, refreshIndicadores, cachedIndicadores } from './indicadores';
import { planReminders } from './notify';
import { db, type Bill, type Transaction } from '@/db/db';
import { savePlan, deletePlan, saveBill, payBill, deleteBill, loadDemoData, ensureSeed } from '@/db/repo';

let n = 0;
const tx = (p: Partial<Transaction>): Transaction => ({
  id: `t${n++}`, type: 'expense', amount: 1000, categoryId: 'x', date: '2026-12-10', note: '', method: 'debito', createdAt: n, updatedAt: n, ...p,
});
const bill = (p: Partial<Bill>): Bill => ({
  id: 'luz', name: 'Luz', categoryId: 'cuentas', amount: 30_000, dueDay: 20, remindDays: 2, active: true, createdAt: 0, ...p,
});

describe('cuotas', () => {
  it('reparte el total en cuotas enteras que suman exacto', () => {
    expect(splitInstallments(100_000, 3)).toEqual([33_334, 33_333, 33_333]);
    expect(splitInstallments(899_990, 12).reduce((a, b) => a + b)).toBe(899_990);
  });
  it('fechas mes a mes, ajustando fin de mes', () => {
    expect(installmentDates('2026-01-31', 3)).toEqual(['2026-01-31', '2026-02-28', '2026-03-31']);
    expect(installmentDates('2026-11-15', 3)).toEqual(['2026-11-15', '2026-12-15', '2027-01-15']);
  });
  it('progreso: pagadas, restante y próxima cuota', () => {
    const plan = { id: 'p', description: 'TV', categoryId: 'x', total: 300_000, count: 3, firstDate: '2026-11-05', card: '', createdAt: 0 };
    const txs = installmentDates(plan.firstDate, 3).map((date, i) => tx({ planId: 'p', installment: i + 1, amount: 100_000, date }));
    const p = planProgress(plan, txs, '2026-12-14');
    expect(p).toMatchObject({ paid: 2, paidAmount: 200_000, remaining: 100_000, done: false });
    expect(p.next?.date).toBe('2027-01-05');
    expect(planProgress(plan, txs, '2027-01-05').done).toBe(true);
  });
  it('comprometido por mes solo cuenta cuotas', () => {
    const txs = [tx({ planId: 'a', date: '2027-01-05', amount: 50_000 }), tx({ date: '2027-01-06', amount: 9_999 }), tx({ planId: 'b', date: '2027-02-01', amount: 20_000 })];
    expect(commitmentsByMonth(txs, ['2027-01', '2027-02', '2027-03'])).toEqual([
      { month: '2027-01', amount: 50_000 },
      { month: '2027-02', amount: 20_000 },
      { month: '2027-03', amount: 0 },
    ]);
  });
});

describe('cuentas del hogar', () => {
  it('día 31 se ajusta al último día del mes', () => {
    expect(billDueDate({ dueDay: 31 }, '2026-02')).toBe('2026-02-28');
    expect(billDueDate({ dueDay: 5 }, '2026-12')).toBe('2026-12-05');
  });
  it('estados: vencida, hoy, pronto, pendiente y pagada (ordenadas por urgencia)', () => {
    const bills = [
      bill({ id: 'a', dueDay: 25 }),
      bill({ id: 'b', dueDay: 10 }),
      bill({ id: 'c', dueDay: 14 }),
      bill({ id: 'd', dueDay: 17 }),
      bill({ id: 'e', dueDay: 1 }),
      bill({ id: 'f', dueDay: 2, active: false }),
    ];
    const r = billInstances(bills, [tx({ billId: 'e', date: '2026-12-01' })], '2026-12', '2026-12-14');
    expect(r.map((i) => [i.bill.id, i.status])).toEqual([
      ['b', 'overdue'],
      ['c', 'today'],
      ['d', 'soon'],
      ['a', 'pending'],
      ['e', 'paid'],
    ]);
    expect(r[0].daysLeft).toBe(-4);
  });
  it('proyección separa gasto fijo del variable', () => {
    const txs = [
      tx({ amount: 140_000, date: '2026-12-10' }), // variable: 10.000 diarios en 14 días
      tx({ amount: 400_000, billId: 'arriendo', date: '2026-12-03' }),
      tx({ amount: 50_000, planId: 'p', date: '2026-12-28' }),
      tx({ type: 'income', amount: 1_000_000 }),
    ];
    const inst = billInstances([bill({ id: 'luz', amount: 30_000, dueDay: 20 })], txs, '2026-12', '2026-12-14');
    const p = projectMonth(txs, inst, 14, 31, '2026-12-14');
    expect(p.daily).toBe(10_000);
    expect(p.projected).toBe(140_000 + 10_000 * 17 + 400_000 + 50_000 + 30_000);
    expect(p.pendingBills).toBe(30_000);
  });
  it('recordatorios: solo cuentas sin pagar y en el futuro, a las 10:00', () => {
    const now = new Date(2026, 11, 14, 12, 0);
    const r = planReminders(
      [bill({ id: 'luz', dueDay: 20, remindDays: 2 }), bill({ id: 'agua', name: 'Agua', dueDay: 15, remindDays: 2 })],
      [tx({ billId: 'luz', date: '2026-12-05' })],
      now,
    );
    // luz de diciembre está pagada; agua de diciembre avisaba el 13 (ya pasó)
    expect(r.map((x) => [x.title.split(' ')[0], x.at.getMonth(), x.at.getDate(), x.at.getHours()])).toEqual([
      ['Luz', 0, 18, 10],
      ['Agua', 0, 13, 10],
    ]);
    expect(new Set(r.map((x) => x.id)).size).toBe(2);
  });
});

describe('cuentas anuales y semestrales', () => {
  const permiso = bill({ id: 'permiso', name: 'Permiso de circulación', frequency: 'yearly', dueMonth: 3, dueDay: 31, remindDays: 15, amount: 120_000 });
  const semestral = bill({ id: 'contri', name: 'Contribuciones', frequency: 'semiannual', dueMonth: 4, dueDay: 30 });
  it('vencen solo en sus meses', () => {
    expect(billOccursIn(permiso, '2027-03')).toBe(true);
    expect(billOccursIn(permiso, '2027-04')).toBe(false);
    expect(billOccursIn(semestral, '2027-04')).toBe(true);
    expect(billOccursIn(semestral, '2027-10')).toBe(true);
    expect(billOccursIn(semestral, '2027-05')).toBe(false);
    expect(billOccursIn(bill({}), '2027-05')).toBe(true); // mensual por defecto
  });
  it('próximo vencimiento', () => {
    expect(nextOccurrence(permiso, '2026-12')).toBe('2027-03');
    expect(nextOccurrence(semestral, '2026-12')).toBe('2027-04');
    expect(nextOccurrence(permiso, '2027-03')).toBe('2027-03');
  });
  it('no aparece en meses que no corresponden', () => {
    expect(billInstances([permiso], [], '2026-12', '2026-12-14')).toEqual([]);
    expect(billInstances([permiso], [], '2027-03', '2027-03-10')[0].due).toBe('2027-03-31');
  });
  it('próximos vencimientos respetan la anticipación de cada cuenta', () => {
    // 20 de febrero: el permiso vence el 31 de marzo (39 días) → aún no
    expect(upcomingBills([permiso], [], [], '2027-02-20').length).toBe(0);
    // 20 de marzo: faltan 11 días y avisa con 15 → sí
    expect(upcomingBills([permiso], [], [], '2027-03-20').map((i) => i.bill.id)).toEqual(['permiso']);
    // Mensual del mes siguiente que vence en 3 días
    const luz = bill({ id: 'luz', dueDay: 2, remindDays: 2 });
    expect(upcomingBills([luz], [tx({ billId: 'luz', date: '2027-03-02' })], [], '2027-03-30').map((i) => i.due)).toEqual(['2027-04-02']);
  });
  it('recordatorio del permiso 15 días antes', () => {
    const r = planReminders([permiso], [], new Date(2027, 2, 1, 12));
    expect(r.map((x) => [x.at.getMonth(), x.at.getDate()])).toEqual([[2, 16]]);
  });
});

describe('indicadores', () => {
  const api = {
    uf: { valor: 39_500.12, fecha: '2026-12-14T03:00:00.000Z' },
    utm: { valor: 69_265, fecha: '2026-12-01T03:00:00.000Z' },
    dolar: { valor: 948.3, fecha: '2026-12-14T03:00:00.000Z' },
    euro: { valor: 1_012.5, fecha: '2026-12-14T03:00:00.000Z' },
  };
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });
  it('lee la respuesta de mindicador.cl', () => {
    expect(parseIndicadores(api, 1)).toEqual({ uf: 39_500.12, utm: 69_265, dolar: 948.3, euro: 1_012.5, fecha: '2026-12-14', obtenido: 1 });
    expect(() => parseIndicadores({ ...api, dolar: { valor: 0, fecha: '' } })).toThrow();
  });
  it('guarda los valores y los usa si no hay conexión', async () => {
    const ok = (async () => new Response(JSON.stringify(api))) as unknown as typeof fetch;
    const down = (async () => {
      throw new Error('sin red');
    }) as unknown as typeof fetch;
    expect((await refreshIndicadores(true, ok))?.uf).toBe(39_500.12);
    expect((await refreshIndicadores(true, down))?.uf).toBe(39_500.12);
    expect((await cachedIndicadores())?.dolar).toBe(948.3);
  });
});

describe('base de datos: cuotas y cuentas', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });
  it('una compra en cuotas crea un movimiento por cuota y se puede editar o borrar', async () => {
    const p = await savePlan({ description: 'TV', categoryId: 'tecnologia', total: 300_000, count: 6, firstDate: '2026-12-05', card: 'Visa' });
    const txs = await db.transactions.where('planId').equals(p.id).sortBy('installment');
    expect(txs.length).toBe(6);
    expect(txs[5]).toMatchObject({ date: '2027-05-05', note: 'TV (6/6)', method: 'credito', amount: 50_000 });
    await savePlan({ description: 'TV', categoryId: 'tecnologia', total: 300_000, count: 3, firstDate: '2026-12-05', card: 'Visa' }, p.id);
    expect(await db.transactions.where('planId').equals(p.id).count()).toBe(3);
    await deletePlan(p.id);
    expect(await db.transactions.count()).toBe(0);
    expect(await db.plans.count()).toBe(0);
  });
  it('pagar una cuenta crea el gasto vinculado; borrarla conserva el historial', async () => {
    const id = await saveBill({ name: ' Luz ', categoryId: 'cuentas', amount: 30_000, dueDay: 20, remindDays: 2 });
    const b = (await db.bills.get(id))!;
    expect(b.name).toBe('Luz');
    const t = await payBill(b, 31_500, '2026-12-18', 'debito');
    expect((await db.transactions.get(t.id))?.billId).toBe(id);
    await deleteBill(id);
    expect((await db.bills.get(id))?.active).toBe(false);
    expect(await db.transactions.count()).toBe(1);
  });
  it('los datos de ejemplo incluyen cuentas y cuotas', async () => {
    await ensureSeed();
    await loadDemoData(new Date(2026, 11, 14));
    expect(await db.bills.count()).toBe(3);
    expect(await db.plans.count()).toBe(2);
    expect(await db.transactions.where('planId').equals('demo-notebook').count()).toBe(12);
    // Mes actual: la luz no está pagada
    expect(await db.transactions.where('billId').equals('demo-luz').filter((t) => t.date >= '2026-12-01').count()).toBe(0);
  });
});
