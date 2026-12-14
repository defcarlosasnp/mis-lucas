// Exportación a Excel (.xlsx) con formato: movimientos, resumen mensual, categorías, cuotas y cuentas.
import type ExcelJS from 'exceljs';
import type { Bill, Category, InstallmentPlan, Transaction } from '@/db/db';
import { byCategory, byMonth } from './stats';
import { planProgress, billDueDate, nextOccurrence } from './commitments';
import { monthLabel, monthKey, shiftMonth, todayISO, currentMonth } from './dates';

export interface ExportInput {
  txs: Transaction[]; // ya filtrados por el rango elegido
  allTxs: Transaction[]; // para calcular el avance de las cuotas
  categories: Category[];
  plans: InstallmentPlan[];
  bills: Bill[];
  from: string; // 'YYYY-MM-DD'
  to: string;
  title: string; // ej: "Diciembre 2026", "Año 2026"
}

const GREEN = 'FF0F9F62';
const CLP = '"$"#,##0;[Red]-"$"#,##0';
const METODO: Record<string, string> = { debito: 'Débito', credito: 'Crédito', efectivo: 'Efectivo', transferencia: 'Transferencia' };
const FRECUENCIA: Record<string, string> = { monthly: 'Mensual', semiannual: 'Semestral', yearly: 'Anual' };

/** Fecha 'YYYY-MM-DD' como fecha de Excel (sin problemas de zona horaria). */
const xlDate = (iso: string) => new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)));

function styleHeader(ws: ExcelJS.Worksheet) {
  const row = ws.getRow(1);
  row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREEN } };
  row.alignment = { vertical: 'middle' };
  row.height = 20;
  ws.views = [{ state: 'frozen', ySplit: 1 }];
}

function totalsRow(ws: ExcelJS.Worksheet, label: string, sumCols: string[], lastDataRow: number) {
  const r = ws.addRow([]);
  r.getCell(1).value = label;
  for (const col of sumCols) {
    r.getCell(col).value = lastDataRow >= 2 ? { formula: `SUM(${col}2:${col}${lastDataRow})` } : 0;
  }
  r.font = { bold: true };
  r.border = { top: { style: 'thin' } };
}

export async function buildWorkbook(input: ExportInput) {
  const { default: Excel } = await import('exceljs');
  const wb = new Excel.Workbook();
  wb.creator = 'Mis Lucas';
  wb.created = new Date();
  const cat = new Map(input.categories.map((c) => [c.id, c]));
  const planById = new Map(input.plans.map((p) => [p.id, p]));
  const billById = new Map(input.bills.map((b) => [b.id, b]));

  // ── Movimientos ──
  const mv = wb.addWorksheet('Movimientos');
  mv.columns = [
    { header: 'Fecha', key: 'fecha', width: 12, style: { numFmt: 'dd-mm-yyyy' } },
    { header: 'Tipo', key: 'tipo', width: 10 },
    { header: 'Categoría', key: 'cat', width: 22 },
    { header: 'Descripción', key: 'nota', width: 32 },
    { header: 'Medio de pago', key: 'metodo', width: 15 },
    { header: 'Ingreso', key: 'ingreso', width: 14, style: { numFmt: CLP } },
    { header: 'Gasto', key: 'gasto', width: 14, style: { numFmt: CLP } },
    { header: 'Detalle', key: 'detalle', width: 22 },
  ];
  const sorted = [...input.txs].sort((a, b) => (a.date === b.date ? a.createdAt - b.createdAt : a.date < b.date ? -1 : 1));
  for (const t of sorted) {
    const plan = t.planId ? planById.get(t.planId) : undefined;
    const bill = t.billId ? billById.get(t.billId) : undefined;
    mv.addRow({
      fecha: xlDate(t.date),
      tipo: t.type === 'income' ? 'Ingreso' : 'Gasto',
      cat: cat.get(t.categoryId)?.name ?? 'Sin categoría',
      nota: t.note,
      metodo: METODO[t.method] ?? t.method,
      ingreso: t.type === 'income' ? t.amount : null,
      gasto: t.type === 'expense' ? t.amount : null,
      detalle: plan ? `Cuota ${t.installment}/${plan.count}` : bill ? `Cuenta: ${bill.name}` : '',
    });
  }
  const lastMv = mv.rowCount;
  totalsRow(mv, 'Total', ['F', 'G'], lastMv);
  styleHeader(mv);
  mv.autoFilter = { from: 'A1', to: `H${Math.max(1, lastMv)}` };

  // ── Resumen mensual ──
  const rs = wb.addWorksheet('Resumen mensual');
  rs.columns = [
    { header: 'Mes', key: 'mes', width: 18 },
    { header: 'Ingresos', key: 'ing', width: 15, style: { numFmt: CLP } },
    { header: 'Gastos', key: 'gas', width: 15, style: { numFmt: CLP } },
    { header: 'Saldo', key: 'saldo', width: 15, style: { numFmt: CLP } },
  ];
  const months: string[] = [];
  for (let m = monthKey(input.from); m <= monthKey(input.to); m = shiftMonth(m, 1)) months.push(m);
  byMonth(input.txs, months).forEach((m, i) => {
    const r = i + 2;
    rs.addRow({ mes: monthLabel(m.month), ing: m.income, gas: m.expense, saldo: { formula: `B${r}-C${r}` } });
  });
  totalsRow(rs, 'Total', ['B', 'C', 'D'], rs.rowCount);
  styleHeader(rs);

  // ── Por categoría ──
  const pc = wb.addWorksheet('Por categoría');
  pc.columns = [
    { header: 'Categoría', key: 'cat', width: 24 },
    { header: 'Tipo', key: 'tipo', width: 10 },
    { header: 'Total', key: 'total', width: 15, style: { numFmt: CLP } },
    { header: '% del tipo', key: 'pct', width: 11, style: { numFmt: '0.0%' } },
    { header: 'N° de movimientos', key: 'n', width: 18 },
  ];
  for (const type of ['expense', 'income'] as const) {
    for (const c of byCategory(input.txs, type)) {
      pc.addRow({ cat: cat.get(c.categoryId)?.name ?? 'Sin categoría', tipo: type === 'income' ? 'Ingreso' : 'Gasto', total: c.total, pct: c.share, n: c.count });
    }
  }
  styleHeader(pc);

  // ── Cuotas ──
  const cu = wb.addWorksheet('Cuotas');
  cu.columns = [
    { header: 'Compra', key: 'desc', width: 24 },
    { header: 'Categoría', key: 'cat', width: 20 },
    { header: 'Tarjeta', key: 'card', width: 12 },
    { header: 'Total', key: 'total', width: 14, style: { numFmt: CLP } },
    { header: 'Cuotas', key: 'count', width: 9 },
    { header: 'Valor cuota', key: 'cuota', width: 14, style: { numFmt: CLP } },
    { header: 'Pagadas', key: 'paid', width: 10 },
    { header: 'Por pagar', key: 'rem', width: 14, style: { numFmt: CLP } },
    { header: 'Primera cuota', key: 'first', width: 14, style: { numFmt: 'dd-mm-yyyy' } },
  ];
  const today = todayISO();
  for (const p of input.plans) {
    const prog = planProgress(p, input.allTxs.filter((t) => t.planId === p.id), today);
    cu.addRow({ desc: p.description, cat: cat.get(p.categoryId)?.name, card: p.card, total: p.total, count: p.count, cuota: Math.round(p.total / p.count), paid: prog.paid, rem: prog.remaining, first: xlDate(p.firstDate) });
  }
  styleHeader(cu);

  // ── Cuentas ──
  const ct = wb.addWorksheet('Cuentas');
  ct.columns = [
    { header: 'Cuenta', key: 'name', width: 24 },
    { header: 'Frecuencia', key: 'freq', width: 12 },
    { header: 'Próximo vencimiento', key: 'due', width: 20, style: { numFmt: 'dd-mm-yyyy' } },
    { header: 'Monto estimado', key: 'amount', width: 16, style: { numFmt: CLP } },
    { header: 'Categoría', key: 'cat', width: 20 },
    { header: 'Avisar (días antes)', key: 'remind', width: 18 },
  ];
  for (const b of input.bills.filter((x) => x.active)) {
    ct.addRow({ name: b.name, freq: FRECUENCIA[b.frequency ?? 'monthly'], due: xlDate(billDueDate(b, nextOccurrence(b, currentMonth()))), amount: b.amount, cat: cat.get(b.categoryId)?.name, remind: b.remindDays });
  }
  styleHeader(ct);

  wb.title = `Mis Lucas — ${input.title}`;
  return wb;
}

export async function workbookBlob(wb: ExcelJS.Workbook) {
  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

export const excelFileName = (title: string) =>
  `mis-lucas-${title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')}.xlsx`;
