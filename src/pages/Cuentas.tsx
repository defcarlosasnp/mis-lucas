import { useMemo, useState } from 'react';
import { BarChart, Bar, XAxis, ResponsiveContainer, Tooltip, Cell } from 'recharts';
import { Plus, CalendarClock, CreditCard, Check, Pencil } from 'lucide-react';
import { toast } from 'sonner';
import { useApp } from '@/App';
import { useBills, useCategories, useMonthTransactions, usePlans, usePlanTransactions } from '@/hooks/data';
import { billInstances, commitmentsByMonth, planProgress, nextOccurrence, billDueDate, type BillInstance } from '@/lib/commitments';
import { formatCLP, formatCompact, formatNumber, parseCLP } from '@/lib/money';
import { currentMonth, monthLabel, shiftMonth, todayISO, dayLabel } from '@/lib/dates';
import { saveBill, deleteBill, payBill, savePlan, deletePlan, restoreTransaction, deleteTransaction } from '@/db/repo';
import type { Bill, BillFrequency, InstallmentPlan, PayMethod } from '@/db/db';
import { Button, Card, CardTitle, EmptyState, Input, Label, Progress, Segmented, Sheet } from '@/components/ui';
import { MonthSwitcher } from '@/components/common';
import { CategoryIcon } from '@/components/CategoryIcon';
import { METHODS } from '@/components/TransactionForm';
import { cn } from '@/lib/utils';

type Tab = 'cuentas' | 'cuotas';

export default function Cuentas() {
  const [tab, setTab] = useState<Tab>(() => (sessionStorage.getItem('ml-tab-cuentas') as Tab) || 'cuentas');
  const change = (t: Tab) => {
    setTab(t);
    try {
      sessionStorage.setItem('ml-tab-cuentas', t);
    } catch {
      /* sin almacenamiento */
    }
  };
  return (
    <div className="space-y-4 animate-[fade_.3s] lg:mx-auto lg:max-w-3xl">
      <h1 className="text-xl font-bold tracking-tight">Cuentas y cuotas</h1>
      <Segmented
        value={tab}
        onChange={change}
        options={[
          { value: 'cuentas', label: <span className="inline-flex items-center gap-1.5"><CalendarClock size={15} /> Cuentas del hogar</span> },
          { value: 'cuotas', label: <span className="inline-flex items-center gap-1.5"><CreditCard size={15} /> Cuotas</span> },
        ]}
      />
      {tab === 'cuentas' ? <BillsTab /> : <PlansTab />}
    </div>
  );
}

// ───────────────────────────── Cuentas del hogar ─────────────────────────────
export const STATUS_LABEL: Record<BillInstance['status'], string> = {
  overdue: 'Vencida',
  today: 'Vence hoy',
  soon: 'Por vencer',
  pending: 'Pendiente',
  paid: 'Pagada',
};
export const STATUS_CLASS: Record<BillInstance['status'], string> = {
  overdue: 'bg-danger-soft text-danger',
  today: 'bg-danger-soft text-danger',
  soon: 'bg-warning-soft text-warning',
  pending: 'bg-surface-2 text-muted',
  paid: 'bg-primary-soft text-primary',
};

export const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

/** Atajos para crear cuentas comunes (los anuales vienen con su mes típico en Chile). */
const PRESETS: Partial<Bill>[] = [
  { name: 'Luz', frequency: 'monthly', categoryId: 'cuentas' },
  { name: 'Agua', frequency: 'monthly', categoryId: 'cuentas' },
  { name: 'Gas', frequency: 'monthly', categoryId: 'cuentas' },
  { name: 'Internet', frequency: 'monthly', categoryId: 'cuentas' },
  { name: 'Celular', frequency: 'monthly', categoryId: 'cuentas' },
  { name: 'Arriendo', frequency: 'monthly', categoryId: 'hogar' },
  { name: 'Gastos comunes', frequency: 'monthly', categoryId: 'hogar' },
  { name: 'Permiso de circulación', frequency: 'yearly', dueMonth: 3, dueDay: 31, remindDays: 15, categoryId: 'transporte' },
  { name: 'SOAP', frequency: 'yearly', dueMonth: 3, dueDay: 31, remindDays: 15, categoryId: 'transporte' },
  { name: 'Revisión técnica', frequency: 'yearly', remindDays: 15, categoryId: 'transporte' },
  { name: 'Contribuciones', frequency: 'semiannual', dueMonth: 4, dueDay: 30, remindDays: 7, categoryId: 'hogar' },
];

export function frequencyText(b: Bill) {
  const f = b.frequency ?? 'monthly';
  if (f === 'monthly') return `día ${b.dueDay}`;
  const m = MESES[(b.dueMonth ?? 1) - 1].toLowerCase();
  if (f === 'yearly') return `anual, ${b.dueDay} de ${m}`;
  return `semestral, ${b.dueDay} de ${m} y ${MESES[((b.dueMonth ?? 1) + 5) % 12].toLowerCase()}`;
}

export function dueText(i: BillInstance) {
  if (i.status === 'paid') return `Pagada ${dayLabel(i.payment!.date).toLowerCase()}`;
  if (i.daysLeft < 0) return `Venció hace ${-i.daysLeft} día${i.daysLeft === -1 ? '' : 's'}`;
  if (i.daysLeft === 0) return 'Vence hoy';
  if (i.daysLeft === 1) return 'Vence mañana';
  return `Vence en ${i.daysLeft} días`;
}

function BillsTab() {
  const { month, setMonth } = useApp();
  const bills = useBills();
  const txs = useMonthTransactions(month);
  const { byId } = useCategories();
  const [editing, setEditing] = useState<Partial<Bill> | null>(null);
  const [paying, setPaying] = useState<BillInstance | null>(null);

  const instances = useMemo(() => billInstances(bills ?? [], txs ?? [], month, todayISO()), [bills, txs, month]);
  // Anuales y semestrales: siempre visibles con su próxima fecha
  const periodic = useMemo(
    () =>
      (bills ?? [])
        .filter((b) => b.active && (b.frequency ?? 'monthly') !== 'monthly')
        .map((bill) => ({ bill, due: billDueDate(bill, nextOccurrence(bill, currentMonth())) }))
        .sort((a, b) => a.due.localeCompare(b.due)),
    [bills],
  );
  if (!bills || !txs) return null;
  const pending = instances.filter((i) => i.status !== 'paid').reduce((s, i) => s + i.bill.amount, 0);
  const paid = instances.filter((i) => i.status === 'paid').reduce((s, i) => s + (i.payment?.amount ?? 0), 0);

  return (
    <>
      <div className="flex items-center justify-between">
        <MonthSwitcher month={month} onChange={setMonth} />
        <Button size="sm" variant="secondary" onClick={() => setEditing({ remindDays: 2, dueDay: 10, categoryId: 'cuentas' })}>
          <Plus size={15} /> Nueva cuenta
        </Button>
      </div>

      {instances.length === 0 && periodic.length > 0 ? (
        <Card className="text-center text-sm text-muted">No hay cuentas que venzan en este mes.</Card>
      ) : instances.length === 0 ? (
        <Card>
          <EmptyState icon={<CalendarClock size={26} />} title="Agrega tus cuentas fijas">
            Luz, agua, internet, arriendo o el plan del celular. Te avisamos antes de que venzan y ves cuánto te falta pagar cada mes.
          </EmptyState>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Card className="p-3">
              <p className="text-xs text-muted">Por pagar</p>
              <p className="tabular text-lg font-semibold">{formatCLP(pending)}</p>
            </Card>
            <Card className="p-3">
              <p className="text-xs text-muted">Pagado</p>
              <p className="tabular text-lg font-semibold text-primary">{formatCLP(paid)}</p>
            </Card>
          </div>
          <Card className="px-2 py-1">
            {instances.map((i) => (
              <div key={i.bill.id} className="flex items-center gap-3 rounded-xl px-2 py-2.5">
                <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => setEditing(i.bill)} aria-label={`Editar ${i.bill.name}`}>
                  <CategoryIcon category={byId.get(i.bill.categoryId)} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{i.bill.name}</p>
                    <p className={cn('text-xs', i.status === 'overdue' || i.status === 'today' ? 'text-danger' : 'text-muted')}>
                      {dueText(i)} · {frequencyText(i.bill)}
                    </p>
                  </div>
                </button>
                <div className="flex flex-col items-end gap-1">
                  <span className="tabular text-sm font-semibold">{formatCLP(i.payment?.amount ?? i.bill.amount)}</span>
                  {i.status === 'paid' ? (
                    <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-medium', STATUS_CLASS.paid)}>
                      <Check size={11} className="mr-0.5 inline" />
                      Pagada
                    </span>
                  ) : (
                    <Button size="sm" className="h-7 rounded-full px-3 text-xs" onClick={() => setPaying(i)}>
                      Pagar
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </Card>
          {month !== currentMonth() && month > currentMonth() && (
            <p className="px-1 text-xs text-muted">Estás viendo un mes futuro: los montos son estimados.</p>
          )}
        </>
      )}

      {periodic.length > 0 && (
        <section>
          <h2 className="mb-2 px-1 text-sm font-semibold text-muted">Pagos anuales y semestrales</h2>
          <Card className="px-2 py-1">
            {periodic.map(({ bill, due }) => (
              <button key={bill.id} onClick={() => setEditing(bill)} className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left hover:bg-surface-2">
                <CategoryIcon category={byId.get(bill.categoryId)} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{bill.name}</p>
                  <p className="text-xs text-muted">Próximo: {dayLabel(due).toLowerCase()} {due.slice(0, 4)}</p>
                </div>
                <span className="tabular text-sm font-semibold">{formatCLP(bill.amount)}</span>
              </button>
            ))}
          </Card>
        </section>
      )}

      <BillSheet editing={editing} onClose={() => setEditing(null)} />
      <PaySheet instance={paying} month={month} onClose={() => setPaying(null)} />
    </>
  );
}

function BillSheet({ editing, onClose }: { editing: Partial<Bill> | null; onClose: () => void }) {
  const { list } = useCategories();
  const [d, setD] = useState<Partial<Bill>>({});
  const [key, setKey] = useState<unknown>(null);
  if (editing !== key) {
    setKey(editing);
    setD(editing ?? {});
  }
  const cats = list.filter((c) => c.type === 'expense' && !c.archived);
  const freq: BillFrequency = d.frequency ?? 'monthly';
  const valid = !!d.name?.trim() && (d.amount ?? 0) > 0 && (d.dueDay ?? 0) >= 1 && (d.dueDay ?? 0) <= 31 && !!d.categoryId;
  const save = async () => {
    if (!valid) return;
    const frequency = d.frequency ?? 'monthly';
    await saveBill(
      { name: d.name!, categoryId: d.categoryId!, amount: d.amount!, dueDay: d.dueDay!, remindDays: d.remindDays ?? 2, frequency, dueMonth: frequency === 'monthly' ? undefined : d.dueMonth ?? 1 },
      d.id,
    );
    toast.success(d.id ? 'Cuenta actualizada' : 'Cuenta agregada');
    onClose();
  };
  return (
    <Sheet open={!!editing} onOpenChange={(o) => !o && onClose()} title={d.id ? 'Editar cuenta' : 'Nueva cuenta del hogar'}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div>
          <Label htmlFor="b-nombre">Nombre</Label>
          <Input id="b-nombre" placeholder="Ej: Luz, Internet, Arriendo" maxLength={40} value={d.name ?? ''} onChange={(e) => setD({ ...d, name: e.target.value })} />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {PRESETS.map((p) => (
              <button key={p.name} type="button" onClick={() => setD({ ...d, ...p })} className="rounded-full bg-surface-2 px-2.5 py-1 text-xs hover:bg-border">
                {p.name}
              </button>
            ))}
          </div>
        </div>
        <div>
          <Label>Se paga</Label>
          <Segmented
            value={freq}
            onChange={(v) => setD({ ...d, frequency: v, dueMonth: v === 'monthly' ? undefined : d.dueMonth ?? 3, remindDays: v === 'monthly' ? Math.min(d.remindDays ?? 2, 5) : Math.max(d.remindDays ?? 7, 7) })}
            options={[
              { value: 'monthly', label: 'Cada mes' },
              { value: 'semiannual', label: 'Semestral' },
              { value: 'yearly', label: 'Una vez al año' },
            ]}
          />
        </div>
        {freq !== 'monthly' && (
          <div>
            <Label htmlFor="b-mes">{freq === 'yearly' ? 'Mes de vencimiento' : 'Primer mes de vencimiento'}</Label>
            <select
              id="b-mes"
              value={d.dueMonth ?? 3}
              onChange={(e) => setD({ ...d, dueMonth: Number(e.target.value) })}
              className="h-11 w-full rounded-xl border border-border bg-surface px-3 text-[15px] text-text outline-none focus:border-primary"
            >
              {MESES.map((m, i) => (
                <option key={m} value={i + 1}>
                  {m}
                  {freq === 'semiannual' ? ` y ${MESES[(i + 6) % 12].toLowerCase()}` : ''}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="b-monto">{freq === 'monthly' ? 'Monto estimado' : 'Monto estimado de cada pago'}</Label>
            <Input id="b-monto" inputMode="numeric" placeholder="$0" className="tabular" value={d.amount ? `$${formatNumber(d.amount)}` : ''} onChange={(e) => setD({ ...d, amount: parseCLP(e.target.value) })} />
          </div>
          <div>
            <Label htmlFor="b-dia">Vence el día</Label>
            <Input id="b-dia" type="number" min={1} max={31} value={d.dueDay ?? ''} onChange={(e) => setD({ ...d, dueDay: Number(e.target.value) || undefined })} />
          </div>
        </div>
        <div>
          <Label>Avisarme</Label>
          <Segmented
            value={String(d.remindDays ?? 2)}
            onChange={(v) => setD({ ...d, remindDays: Number(v) })}
            options={
              freq === 'monthly'
                ? [
                    { value: '0', label: 'El día' },
                    { value: '1', label: '1 día antes' },
                    { value: '3', label: '3 días' },
                    { value: '5', label: '5 días' },
                  ]
                : [
                    { value: '3', label: '3 días' },
                    { value: '7', label: '1 semana' },
                    { value: '15', label: '15 días' },
                    { value: '30', label: '1 mes' },
                  ]
            }
          />
        </div>
        <div>
          <Label>Categoría</Label>
          <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
            {cats.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setD({ ...d, categoryId: c.id })}
                className={cn('flex shrink-0 items-center gap-1.5 rounded-full border py-1 pl-1 pr-3 text-sm', d.categoryId === c.id ? 'border-primary bg-primary-soft' : 'border-border')}
              >
                <CategoryIcon category={c} size={24} className="rounded-full" />
                {c.name}
              </button>
            ))}
          </div>
        </div>
        <div className="flex gap-2">
          {d.id && (
            <Button
              variant="danger"
              size="lg"
              onClick={async () => {
                await deleteBill(d.id!);
                toast('Cuenta eliminada. Sus pagos siguen en Movimientos.');
                onClose();
              }}
            >
              Eliminar
            </Button>
          )}
          <Button type="submit" size="lg" className="flex-1" disabled={!valid}>
            Guardar
          </Button>
        </div>
      </form>
    </Sheet>
  );
}

function PaySheet({ instance, month, onClose }: { instance: BillInstance | null; month: string; onClose: () => void }) {
  const [amount, setAmount] = useState(0);
  const [method, setMethod] = useState<PayMethod>('debito');
  const [key, setKey] = useState<unknown>(null);
  if (instance !== key) {
    setKey(instance);
    setAmount(instance?.bill.amount ?? 0);
  }
  const pay = async () => {
    if (!instance || amount <= 0) return;
    // Si pagas un mes que no es el actual, se registra en la fecha de vencimiento
    const date = month === currentMonth() ? todayISO() : instance.due;
    const tx = await payBill(instance.bill, amount, date, method);
    onClose();
    toast.success(`${instance.bill.name} pagada: ${formatCLP(amount)}`, {
      action: {
        label: 'Deshacer',
        onClick: async () => {
          const removed = await deleteTransaction(tx.id);
          if (!removed) await restoreTransaction(tx);
        },
      },
    });
  };
  return (
    <Sheet open={!!instance} onOpenChange={(o) => !o && onClose()} title={`Pagar ${instance?.bill.name ?? ''}`} description="Se registrará como gasto en este mes.">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          pay();
        }}
      >
        <div className="flex items-baseline rounded-2xl bg-surface-2 px-4 py-2">
          <span className="mr-1 text-2xl font-semibold text-expense">$</span>
          <input
            autoFocus
            inputMode="numeric"
            aria-label="Monto pagado"
            className="tabular w-full bg-transparent text-3xl font-semibold outline-none"
            value={amount ? formatNumber(amount) : ''}
            onChange={(e) => setAmount(parseCLP(e.target.value))}
          />
        </div>
        <div className="grid grid-cols-4 gap-2">
          {METHODS.map(({ value, label, icon: Icon }) => (
            <button
              key={value}
              type="button"
              onClick={() => setMethod(value)}
              aria-pressed={method === value}
              className={cn('flex flex-col items-center gap-1 rounded-xl border py-2 text-xs', method === value ? 'border-primary bg-primary-soft' : 'border-border text-muted')}
            >
              <Icon size={18} />
              {label}
            </button>
          ))}
        </div>
        <Button type="submit" size="lg" className="w-full" disabled={amount <= 0}>
          <Check size={18} /> Marcar como pagada
        </Button>
      </form>
    </Sheet>
  );
}

// ───────────────────────────── Cuotas ─────────────────────────────
function PlansTab() {
  const plans = usePlans();
  const planTxs = usePlanTransactions();
  const { byId } = useCategories();
  const [editing, setEditing] = useState<Partial<InstallmentPlan> | null>(null);
  const today = todayISO();
  const months = useMemo(() => Array.from({ length: 12 }, (_, i) => shiftMonth(currentMonth(), i)), []);
  const committed = useMemo(() => commitmentsByMonth(planTxs ?? [], months), [planTxs, months]);
  const byPlan = useMemo(() => {
    const m = new Map<string, typeof planTxs>();
    for (const t of planTxs ?? []) m.set(t.planId!, [...(m.get(t.planId!) ?? []), t]);
    return m;
  }, [planTxs]);

  if (!plans || !planTxs) return null;
  const rows = plans.map((p) => ({ plan: p, prog: planProgress(p, byPlan.get(p.id) ?? [], today) }));
  const active = rows.filter((r) => !r.prog.done);
  const done = rows.filter((r) => r.prog.done);
  const totalDebt = active.reduce((s, r) => s + r.prog.remaining, 0);
  const nextMonth = committed[1]?.amount ?? 0;

  return (
    <>
      <div className="flex justify-end">
        <Button size="sm" variant="secondary" onClick={() => setEditing({ count: 3, firstDate: today, categoryId: 'tecnologia' })}>
          <Plus size={15} /> Nueva compra en cuotas
        </Button>
      </div>

      {plans.length === 0 ? (
        <Card>
          <EmptyState icon={<CreditCard size={26} />} title="¿Compraste algo en cuotas?">
            Regístralo una vez y cada cuota aparecerá sola en su mes. Así sabes cuánto tienes comprometido de tu sueldo.
          </EmptyState>
        </Card>
      ) : (
        <>
          <Card>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <CardTitle>Deuda en cuotas</CardTitle>
                <p className="tabular text-xl font-bold">{formatCLP(totalDebt)}</p>
              </div>
              <div>
                <CardTitle>{monthLabel(months[1])}</CardTitle>
                <p className="tabular text-xl font-bold text-expense">{formatCLP(nextMonth)}</p>
              </div>
            </div>
            <p className="mt-3 text-xs text-muted">Comprometido los próximos 12 meses</p>
            <div className="mt-1 h-32">
              <ResponsiveContainer>
                <BarChart data={committed.map((c) => ({ ...c, label: monthLabel(c.month, false).replace('.', '') }))} margin={{ left: 0, right: 0, top: 6 }}>
                  <XAxis dataKey="label" tickLine={false} axisLine={false} interval={0} tick={{ fill: 'var(--muted)', fontSize: 10 }} />
                  <Tooltip
                    cursor={{ fill: 'var(--surface-2)' }}
                    contentStyle={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, color: 'var(--text)' }}
                    formatter={(v) => [formatCLP(Number(v)), 'Cuotas']}
                    labelFormatter={(_, p) => (p?.[0] ? monthLabel(p[0].payload.month) : '')}
                  />
                  <Bar dataKey="amount" radius={[4, 4, 0, 0]} isAnimationActive={false}>
                    {committed.map((c, i) => (
                      <Cell key={c.month} fill={i === 0 ? 'var(--primary)' : 'var(--expense)'} fillOpacity={i === 0 ? 1 : 0.75} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            {committed.some((c) => c.amount > 0) && (
              <p className="mt-1 text-xs text-muted">
                Máximo {formatCompact(Math.max(...committed.map((c) => c.amount)))} al mes · se libera por completo en{' '}
                {monthLabel(committed.reduce((last, c) => (c.amount > 0 ? c.month : last), months[0])).toLowerCase()}
              </p>
            )}
          </Card>

          <section className="space-y-2">
            {active.map(({ plan, prog }) => (
              <Card key={plan.id} className="p-3">
                <button className="flex w-full items-center gap-3 text-left" onClick={() => setEditing(plan)}>
                  <CategoryIcon category={byId.get(plan.categoryId)} />
                  <div className="min-w-0 flex-1">
                    <div className="flex justify-between gap-2">
                      <span className="truncate font-medium">{plan.description}</span>
                      <span className="tabular shrink-0 text-sm font-semibold">{formatCLP(Math.round(plan.total / plan.count))}/mes</span>
                    </div>
                    <p className="text-xs text-muted">
                      {prog.paid} de {plan.count} cuotas pagadas
                      {plan.card ? ` · ${plan.card}` : ''}
                      {prog.next ? ` · próxima ${dayLabel(prog.next.date).toLowerCase()}` : ''}
                    </p>
                    <Progress className="mt-2" value={prog.paid / plan.count} />
                    <p className="mt-1 text-xs text-muted">Te faltan {formatCLP(prog.remaining)}</p>
                  </div>
                </button>
              </Card>
            ))}
          </section>

          {done.length > 0 && (
            <section>
              <h2 className="mb-2 px-1 text-sm font-semibold text-muted">Pagadas por completo</h2>
              <Card className="px-2 py-1">
                {done.map(({ plan }) => (
                  <button key={plan.id} className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left opacity-70 hover:bg-surface-2" onClick={() => setEditing(plan)}>
                    <CategoryIcon category={byId.get(plan.categoryId)} size={32} />
                    <span className="min-w-0 flex-1 truncate">{plan.description}</span>
                    <span className="tabular text-sm">{formatCLP(plan.total)}</span>
                  </button>
                ))}
              </Card>
            </section>
          )}
        </>
      )}

      <PlanSheet editing={editing} onClose={() => setEditing(null)} />
    </>
  );
}

const COUNTS = [2, 3, 6, 10, 12, 24];

function PlanSheet({ editing, onClose }: { editing: Partial<InstallmentPlan> | null; onClose: () => void }) {
  const { list } = useCategories();
  const [d, setD] = useState<Partial<InstallmentPlan>>({});
  const [withInterest, setWithInterest] = useState(false);
  const [cuota, setCuota] = useState(0);
  const [key, setKey] = useState<unknown>(null);
  if (editing !== key) {
    setKey(editing);
    setD(editing ?? {});
    setWithInterest(false);
    setCuota(editing?.total && editing.count ? Math.round(editing.total / editing.count) : 0);
  }
  const cats = list.filter((c) => c.type === 'expense' && !c.archived);
  const count = d.count ?? 3;
  const total = withInterest ? cuota * count : d.total ?? 0;
  const valid = !!d.description?.trim() && total > 0 && count >= 2 && count <= 48 && !!d.firstDate && !!d.categoryId;

  const save = async () => {
    if (!valid) return;
    await savePlan({ description: d.description!, categoryId: d.categoryId!, total, count, firstDate: d.firstDate!, card: d.card ?? '' }, d.id);
    toast.success(d.id ? 'Compra actualizada' : `${count} cuotas de ${formatCLP(Math.round(total / count))} agregadas`);
    onClose();
  };

  return (
    <Sheet open={!!editing} onOpenChange={(o) => !o && onClose()} title={d.id ? 'Editar compra en cuotas' : 'Nueva compra en cuotas'}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div>
          <Label htmlFor="p-desc">¿Qué compraste?</Label>
          <Input id="p-desc" placeholder="Ej: Notebook, refrigerador" maxLength={40} value={d.description ?? ''} onChange={(e) => setD({ ...d, description: e.target.value })} />
        </div>
        <div>
          <Label>Número de cuotas</Label>
          <div className="grid grid-cols-6 gap-1.5">
            {COUNTS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setD({ ...d, count: c })}
                className={cn('h-10 rounded-xl border text-sm font-semibold', count === c ? 'border-primary bg-primary-soft' : 'border-border')}
              >
                {c}
              </button>
            ))}
          </div>
          <Input
            type="number"
            min={2}
            max={48}
            aria-label="Otro número de cuotas"
            className="mt-2"
            placeholder="Otro número"
            value={COUNTS.includes(count) ? '' : count}
            onChange={(e) => setD({ ...d, count: Math.min(48, Number(e.target.value) || 3) })}
          />
        </div>
        <Segmented
          value={withInterest ? 'si' : 'no'}
          onChange={(v) => setWithInterest(v === 'si')}
          options={[
            { value: 'no', label: 'Sin interés' },
            { value: 'si', label: 'Con interés' },
          ]}
        />
        {withInterest ? (
          <div>
            <Label htmlFor="p-cuota">Valor de cada cuota (lo que dice tu estado de cuenta)</Label>
            <Input id="p-cuota" inputMode="numeric" className="tabular" placeholder="$0" value={cuota ? `$${formatNumber(cuota)}` : ''} onChange={(e) => setCuota(parseCLP(e.target.value))} />
            {cuota > 0 && <p className="mt-1 text-xs text-muted">Total a pagar: {formatCLP(cuota * count)}</p>}
          </div>
        ) : (
          <div>
            <Label htmlFor="p-total">Precio total</Label>
            <Input id="p-total" inputMode="numeric" className="tabular" placeholder="$0" value={d.total ? `$${formatNumber(d.total)}` : ''} onChange={(e) => setD({ ...d, total: parseCLP(e.target.value) })} />
            {(d.total ?? 0) > 0 && (
              <p className="mt-1 text-xs text-muted">
                {count} cuotas de {formatCLP(Math.floor(d.total! / count))}
              </p>
            )}
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="p-fecha">Primera cuota</Label>
            <Input id="p-fecha" type="date" value={d.firstDate ?? ''} onChange={(e) => setD({ ...d, firstDate: e.target.value })} />
          </div>
          <div>
            <Label htmlFor="p-card">Tarjeta (opcional)</Label>
            <Input id="p-card" placeholder="Ej: Visa" maxLength={20} value={d.card ?? ''} onChange={(e) => setD({ ...d, card: e.target.value })} />
          </div>
        </div>
        <div>
          <Label>Categoría</Label>
          <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
            {cats.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setD({ ...d, categoryId: c.id })}
                className={cn('flex shrink-0 items-center gap-1.5 rounded-full border py-1 pl-1 pr-3 text-sm', d.categoryId === c.id ? 'border-primary bg-primary-soft' : 'border-border')}
              >
                <CategoryIcon category={c} size={24} className="rounded-full" />
                {c.name}
              </button>
            ))}
          </div>
        </div>
        {d.id && <p className="flex gap-2 text-xs text-muted"><Pencil size={14} className="shrink-0" /> Al guardar se vuelven a generar todas las cuotas de esta compra.</p>}
        <div className="flex gap-2">
          {d.id && (
            <Button
              variant="danger"
              size="lg"
              onClick={async () => {
                await deletePlan(d.id!);
                toast('Compra y sus cuotas eliminadas');
                onClose();
              }}
            >
              Eliminar
            </Button>
          )}
          <Button type="submit" size="lg" className="flex-1" disabled={!valid}>
            Guardar
          </Button>
        </div>
      </form>
    </Sheet>
  );
}

