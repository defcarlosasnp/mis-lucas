import { useMemo } from 'react';
import { Link } from 'react-router';
import { PieChart, Pie, Cell, ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { TrendingUp, TrendingDown, Wallet, Sparkles, Settings, CalendarClock } from 'lucide-react';
import { useApp } from '@/App';
import { useBills, useBudgets, useCategories, useHasTransactions, useLastMonths, useMonthTransactions } from '@/hooks/data';
import { billInstances, projectMonth, upcomingBills } from '@/lib/commitments';
import { todayISO, shiftMonth } from '@/lib/dates';
import { Indicators } from '@/components/Indicators';
import { STATUS_CLASS, STATUS_LABEL, dueText } from '@/lib/billText';
import { totals, byCategory, byMonth, budgetStatus, pace } from '@/lib/stats';
import { formatCLP, formatCompact } from '@/lib/money';
import { monthLabel, monthProgress } from '@/lib/dates';
import { Card, CardTitle, Progress, Button, EmptyState } from '@/components/ui';
import { MonthSwitcher, TransactionRow } from '@/components/common';
import { CategoryIcon } from '@/components/CategoryIcon';
import { loadDemoData } from '@/db/repo';
import { cn } from '@/lib/utils';

export default function Inicio() {
  const { month, setMonth, openEdit, openNew } = useApp();
  const txs = useMonthTransactions(month);
  const hasAny = useHasTransactions();
  const budgets = useBudgets();
  const { byId } = useCategories();
  const { months, txs: lastTxs } = useLastMonths(month, 6);

  const t = useMemo(() => totals(txs ?? []), [txs]);
  const cats = useMemo(() => byCategory(txs ?? [], 'expense'), [txs]);
  const bars = useMemo(
    () => byMonth(lastTxs ?? [], months).map((m) => ({ ...m, label: monthLabel(m.month, false).replace('.', '') })),
    [lastTxs, months],
  );
  const total = budgets?.find((b) => b.id === 'total');
  const status = total ? budgetStatus([total], txs ?? [])[0] : undefined;
  const prog = monthProgress(month);
  const bills = useBills();
  const instances = useMemo(() => billInstances(bills ?? [], txs ?? [], month, todayISO()), [bills, txs, month]);
  const proj = projectMonth(txs ?? [], prog.current ? instances : [], prog.elapsed, prog.total, todayISO());
  const rhythm = { ...pace(t.expense, total?.amount, prog.elapsed, prog.total), projected: proj.projected, daily: proj.daily };
  const nextTxs = useMonthTransactions(shiftMonth(month, 1));
  const upcoming = useMemo(() => upcomingBills(bills ?? [], txs ?? [], nextTxs ?? [], todayISO()).slice(0, 4), [bills, txs, nextTxs]);
  const recent = useMemo(() => [...(txs ?? [])].sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1)).slice(0, 5), [txs]);

  if (txs === undefined) return null;
  const empty = txs.length === 0;

  return (
    <div className="animate-[fade_.3s]">
      <header className="mb-4 flex items-center justify-between lg:mb-6">
        <div className="flex items-center gap-2">
          <img src="./icon.svg" alt="" className="h-8 w-8 lg:hidden" />
          <h1 className="whitespace-nowrap text-lg font-bold tracking-tight lg:hidden">Mis Lucas</h1>
          <h1 className="hidden text-2xl font-bold tracking-tight lg:block">Resumen</h1>
        </div>
        <div className="flex items-center">
          <MonthSwitcher month={month} onChange={setMonth} />
          <Link to="/ajustes" aria-label="Ajustes" className="grid h-10 w-9 place-items-center rounded-xl text-muted hover:bg-surface-2 lg:hidden">
            <Settings size={19} />
          </Link>
        </div>
      </header>

      {/* En escritorio las tarjetas fluyen en dos columnas */}
      <div className="space-y-4 lg:block lg:columns-2 lg:gap-5 lg:space-y-0 lg:[&>*]:mb-5 lg:[&>*]:break-inside-avoid">

      {/* Saldo */}
      <Card className="relative overflow-hidden bg-gradient-to-br from-primary-soft to-surface">
        <CardTitle>Saldo del mes</CardTitle>
        <p className={cn('tabular mt-1 text-4xl font-bold tracking-tight', t.balance < 0 && 'text-danger')}>{formatCLP(t.balance)}</p>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <button onClick={() => openNew('income')} className="rounded-xl bg-surface/70 p-3 text-left">
            <span className="flex items-center gap-1.5 text-xs text-muted">
              <TrendingUp size={14} className="text-income" /> Ingresos
            </span>
            <span className="tabular mt-0.5 block font-semibold text-income">{formatCLP(t.income)}</span>
          </button>
          <button onClick={() => openNew('expense')} className="rounded-xl bg-surface/70 p-3 text-left">
            <span className="flex items-center gap-1.5 text-xs text-muted">
              <TrendingDown size={14} className="text-expense" /> Gastos
            </span>
            <span className="tabular mt-0.5 block font-semibold text-expense">{formatCLP(t.expense)}</span>
          </button>
        </div>
      </Card>

      {prog.current && upcoming.length > 0 && (
        <Card className="px-2 py-2">
          <div className="flex items-center justify-between px-2 pb-1">
            <CardTitle className="flex items-center gap-1.5">
              <CalendarClock size={15} /> Próximos vencimientos
            </CardTitle>
            <Link to="/cuentas" className="text-sm font-medium text-primary">
              Ver cuentas
            </Link>
          </div>
          {upcoming.map((i) => (
            <Link key={i.bill.id} to="/cuentas" className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-surface-2">
              <CategoryIcon category={byId.get(i.bill.categoryId)} size={34} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{i.bill.name}</p>
                <p className="text-xs text-muted">{dueText(i)}</p>
              </div>
              <div className="flex flex-col items-end gap-0.5">
                <span className="tabular text-sm font-semibold">{formatCLP(i.bill.amount)}</span>
                <span className={cn('rounded-full px-2 py-0.5 text-[10px] font-medium', STATUS_CLASS[i.status])}>{STATUS_LABEL[i.status]}</span>
              </div>
            </Link>
          ))}
        </Card>
      )}

      {empty ? (
        <Card className="lg:[column-span:all]">
          <EmptyState icon={<Wallet size={26} />} title="Aún no hay movimientos este mes">
            <p>Toca el botón + para registrar tu primer gasto o ingreso.</p>
            {/* Solo con la app vacía: en un mes nuevo mezclaría sueldos y gastos ficticios con los reales */}
            {hasAny === false && (
              <Button variant="outline" size="sm" className="mt-4" onClick={() => loadDemoData()}>
                <Sparkles size={16} /> Probar con datos de ejemplo
              </Button>
            )}
          </EmptyState>
        </Card>
      ) : (
        <>
          {/* Presupuesto y ritmo */}
          <Card>
            <div className="flex items-center justify-between">
              <CardTitle>Presupuesto del mes</CardTitle>
              <Link to="/presupuesto" className="text-sm font-medium text-primary">
                {total ? 'Ajustar' : 'Definir'}
              </Link>
            </div>
            {status ? (
              <>
                <p className="tabular mt-2 text-sm">
                  <span className="text-lg font-semibold">{formatCLP(status.spent)}</span>
                  <span className="text-muted"> de {formatCLP(status.limit)}</span>
                </p>
                <Progress className="mt-2" value={status.ratio} tone={status.state} />
                <p className={cn('mt-2 text-sm', status.state === 'over' ? 'text-danger' : status.state === 'warn' ? 'text-warning' : 'text-muted')}>
                  {status.state === 'over'
                    ? `Te pasaste por ${formatCLP(-status.remaining)}.`
                    : prog.current
                      ? `Te quedan ${formatCLP(status.remaining)}: unos ${formatCLP(rhythm.perDayLeft ?? 0)} por día hasta fin de mes.`
                      : `Quedaron ${formatCLP(status.remaining)} sin gastar.`}
                </p>
              </>
            ) : (
              <p className="mt-2 text-sm text-muted">Define un límite mensual para saber cuánto puedes gastar cada día.</p>
            )}
            {prog.current && prog.elapsed > 0 && (
              <div className="mt-3 grid grid-cols-2 gap-3 border-t border-border pt-3 text-sm">
                <div>
                  <p className="text-xs text-muted">Promedio diario</p>
                  <p className="tabular font-semibold">{formatCLP(rhythm.daily)}</p>
                </div>
                <div title="Gasto variable a tu ritmo actual + cuotas y cuentas del mes">
                  <p className="text-xs text-muted">Proyección a fin de mes</p>
                  <p className={cn('tabular font-semibold', total && rhythm.projected > total.amount && 'text-danger')}>{formatCLP(rhythm.projected)}</p>
                </div>
              </div>
            )}
          </Card>

          {/* Gastos por categoría */}
          {cats.length > 0 && (
            <Card>
              <CardTitle>¿En qué se fueron las lucas?</CardTitle>
              <div className="mt-2 flex items-center gap-4">
                <div className="h-36 w-36 shrink-0">
                  <ResponsiveContainer>
                    <PieChart>
                      <Pie data={cats} dataKey="total" nameKey="categoryId" innerRadius="62%" outerRadius="100%" paddingAngle={2} stroke="none" isAnimationActive={false}>
                        {cats.map((c) => (
                          <Cell key={c.categoryId} fill={byId.get(c.categoryId)?.color ?? '#888'} />
                        ))}
                      </Pie>
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <ul className="min-w-0 flex-1 space-y-1.5">
                  {cats.slice(0, 5).map((c) => {
                    const cat = byId.get(c.categoryId);
                    return (
                      <li key={c.categoryId} className="flex items-center gap-2 text-sm">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: cat?.color }} />
                        <span className="min-w-0 flex-1 truncate">{cat?.name ?? 'Sin categoría'}</span>
                        <span className="tabular text-muted">{Math.round(c.share * 100)}%</span>
                      </li>
                    );
                  })}
                  {cats.length > 5 && <li className="text-xs text-muted">y {cats.length - 5} categorías más</li>}
                </ul>
              </div>
              <div className="mt-3 space-y-2 border-t border-border pt-3">
                {cats.slice(0, 3).map((c) => {
                  const cat = byId.get(c.categoryId);
                  return (
                    <div key={c.categoryId} className="flex items-center gap-3">
                      <CategoryIcon category={cat} size={32} />
                      <div className="min-w-0 flex-1">
                        <div className="flex justify-between text-sm">
                          <span className="truncate">{cat?.name}</span>
                          <span className="tabular font-medium">{formatCLP(c.total)}</span>
                        </div>
                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-2">
                          <div className="h-full rounded-full" style={{ width: `${c.share * 100}%`, background: cat?.color }} />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          )}

          {/* Últimos 6 meses */}
          <Card>
            <CardTitle>Últimos 6 meses</CardTitle>
            <div className="mt-3 h-44">
              <ResponsiveContainer>
                <BarChart data={bars} barGap={2} margin={{ left: -12, right: 4, top: 4 }}>
                  <CartesianGrid vertical={false} stroke="var(--border)" />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: 'var(--muted)', fontSize: 12 }} />
                  <YAxis tickFormatter={formatCompact} tickLine={false} axisLine={false} tick={{ fill: 'var(--muted)', fontSize: 11 }} width={52} />
                  <Tooltip
                    cursor={{ fill: 'var(--surface-2)' }}
                    contentStyle={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, color: 'var(--text)' }}
                    formatter={(v, name) => [formatCLP(Number(v)), name === 'income' ? 'Ingresos' : 'Gastos']}
                    labelFormatter={(_, p) => (p?.[0] ? monthLabel(p[0].payload.month) : '')}
                  />
                  <Bar dataKey="income" fill="var(--income)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                  <Bar dataKey="expense" fill="var(--expense)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Indicators />

          {/* Recientes */}
          <Card className="px-2">
            <div className="flex items-center justify-between px-2">
              <CardTitle>Últimos movimientos</CardTitle>
              <Link to="/movimientos" className="text-sm font-medium text-primary">
                Ver todos
              </Link>
            </div>
            <div className="mt-1">
              {recent.map((tx) => (
                <TransactionRow key={tx.id} tx={tx} category={byId.get(tx.categoryId)} onClick={() => openEdit(tx)} />
              ))}
            </div>
          </Card>
        </>
      )}
      </div>
    </div>
  );
}
