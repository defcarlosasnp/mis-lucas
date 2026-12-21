import { useEffect, useMemo, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { Trash2, CreditCard, Banknote, ArrowLeftRight, Landmark, Info } from 'lucide-react';
import { Link } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/db';
import { ScanReceipt, ScanSummary, type ScanOutcome } from './ScanReceipt';
import { suggestCategory, type Suggestion } from '@/lib/learn';
import { shiftMonth, currentMonth, defaultDateFor, monthKey, monthLabel } from '@/lib/dates';
import { Button, Input, Label, Segmented, Sheet } from './ui';
import { CategoryIcon } from './CategoryIcon';
import { useCategories } from '@/hooks/data';
import { addTransaction, updateTransaction, deleteTransaction, restoreTransaction, savePlan } from '@/db/repo';
import type { PayMethod, Transaction, TxType } from '@/db/db';
import { formatCLP, formatNumber, parseCLP } from '@/lib/money';
import { cn } from '@/lib/utils';

const schema = z.object({
  type: z.enum(['expense', 'income']),
  amount: z.number().int().positive('Ingresa un monto mayor a $0').max(99_999_999_999, 'Monto demasiado grande'),
  categoryId: z.string().min(1, 'Elige una categoría'),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida'),
  note: z.string().max(120, 'Máximo 120 caracteres'),
  method: z.enum(['debito', 'credito', 'efectivo', 'transferencia']),
});
type FormValues = z.infer<typeof schema>;

export const METHODS: { value: PayMethod; label: string; icon: typeof CreditCard }[] = [
  { value: 'debito', label: 'Débito', icon: Landmark },
  { value: 'credito', label: 'Crédito', icon: CreditCard },
  { value: 'efectivo', label: 'Efectivo', icon: Banknote },
  { value: 'transferencia', label: 'Transfer.', icon: ArrowLeftRight },
];

const QUICK = [1_000, 5_000, 10_000, 20_000];

export interface FormState {
  open: boolean;
  type?: TxType;
  editing?: Transaction;
}

export function TransactionForm({ state, month, onClose }: { state: FormState; month: string; onClose: () => void }) {
  const { list } = useCategories();
  const editing = state.editing;
  const amountRef = useRef<HTMLInputElement | null>(null);
  const [cuotas, setCuotas] = useState(1);
  const [scan, setScan] = useState<ScanOutcome | null>(null);
  const [suggested, setSuggested] = useState<Suggestion | null>(null);
  // Historial del último año para sugerir categorías (solo mientras el formulario está abierto)
  const history = useLiveQuery(
    () => (state.open ? db.transactions.where('date').aboveOrEqual(`${shiftMonth(currentMonth(), -12)}-01`).filter((t) => t.type === 'expense').toArray() : []),
    [state.open],
  );

  const defaults = useMemo<FormValues>(
    () =>
      editing
        ? { type: editing.type, amount: editing.amount, categoryId: editing.categoryId, date: editing.date, note: editing.note, method: editing.method }
        : { type: state.type ?? 'expense', amount: 0, categoryId: '', date: defaultDateFor(month), note: '', method: 'debito' },
    // state.open: recalcula la fecha en cada apertura (la app puede quedar abierta de un día a otro)
    [editing, state.type, state.open, month],
  );

  const { control, handleSubmit, watch, setValue, reset, register, formState } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: defaults,
  });

  useEffect(() => {
    if (state.open) {
      reset(defaults);
      setCuotas(1);
      setScan(null);
      setSuggested(null);
      // El teclado numérico aparece de inmediato al abrir
      setTimeout(() => amountRef.current?.focus(), 80);
    }
  }, [state.open, defaults, reset]);

  const type = watch('type');
  const amount = watch('amount');
  const cats = list.filter((c) => c.type === type && (!c.archived || c.id === editing?.categoryId));

  const method = watch('method');
  const note = watch('note');
  const categoryId = watch('categoryId');

  // Al escribir el comercio, sugiere la categoría que usaste antes (si aún no eliges una)
  useEffect(() => {
    if (!state.open || editing || type !== 'expense' || scan) return;
    const t = setTimeout(() => {
      if (categoryId && categoryId !== suggested?.categoryId) return;
      const s = suggestCategory(note ?? '', history ?? []);
      if (s && list.some((c) => c.id === s.categoryId && !c.archived)) {
        setValue('categoryId', s.categoryId, { shouldValidate: true });
        setSuggested(s);
      }
    }, 400);
    return () => clearTimeout(t);
  }, [note, history, state.open, editing, type, scan, categoryId, suggested, list, setValue]);

  const applyScan = (r: ScanOutcome) => {
    setScan(r);
    setValue('type', 'expense');
    if (r.total) setValue('amount', r.total, { shouldValidate: true });
    if (r.date) setValue('date', r.date);
    if (r.merchant) setValue('note', r.merchant);
    if (r.method) setValue('method', r.method);
    const s = suggestCategory(r.merchant ?? '', history ?? [], r.categoryHint);
    if (s && list.some((c) => c.id === s.categoryId && !c.archived)) {
      setValue('categoryId', s.categoryId, { shouldValidate: true });
      setSuggested(s);
    }
  };
  const inCuotas = !editing && type === 'expense' && method === 'credito' && cuotas > 1;

  const onSubmit = async (v: FormValues) => {
    if (inCuotas) {
      const cat = list.find((c) => c.id === v.categoryId);
      await savePlan({ description: v.note || cat?.name || 'Compra', categoryId: v.categoryId, total: v.amount, count: cuotas, firstDate: v.date, card: '' });
      toast.success(`${cuotas} cuotas de ${formatCLP(Math.floor(v.amount / cuotas))} agregadas`);
      onClose();
      return;
    }
    if (editing) {
      await updateTransaction(editing.id, v);
      toast.success('Movimiento actualizado');
    } else {
      await addTransaction(v);
      const m = monthKey(v.date);
      const where = m === currentMonth() ? '' : ` en ${monthLabel(m).toLowerCase()}`;
      toast.success(`${v.type === 'income' ? 'Ingreso' : 'Gasto'} de ${formatCLP(v.amount)} guardado${where}`);
    }
    onClose();
  };

  const onDelete = async () => {
    if (!editing) return;
    const removed = await deleteTransaction(editing.id);
    onClose();
    toast('Movimiento eliminado', {
      action: { label: 'Deshacer', onClick: () => removed && restoreTransaction(removed) },
    });
  };

  return (
    <Sheet open={state.open} onOpenChange={(o) => !o && onClose()} title={editing ? 'Editar movimiento' : 'Nuevo movimiento'}>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
        {!editing &&
          (scan ? (
            <ScanSummary r={scan} categoryName={list.find((c) => c.id === categoryId)?.name} learned={suggested?.source === 'historial'} />
          ) : (
            <ScanReceipt onResult={applyScan} />
          ))}
        <Controller
          control={control}
          name="type"
          render={({ field }) => (
            <Segmented
              value={field.value}
              onChange={(v) => {
                field.onChange(v);
                setValue('categoryId', '');
              }}
              options={[
                { value: 'expense', label: 'Gasto', tone: 'text-expense' },
                { value: 'income', label: 'Ingreso', tone: 'text-income' },
              ]}
            />
          )}
        />

        <div>
          <Label htmlFor="monto">Monto</Label>
          <Controller
            control={control}
            name="amount"
            render={({ field }) => (
              <div className={cn('flex items-baseline rounded-2xl border bg-surface-2 px-4 py-2', formState.errors.amount ? 'border-danger' : 'border-transparent')}>
                <span className={cn('mr-1 text-3xl font-semibold', type === 'income' ? 'text-income' : 'text-expense')}>$</span>
                <input
                  id="monto"
                  ref={(el) => {
                    field.ref(el);
                    amountRef.current = el;
                  }}
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="0"
                  className="tabular w-full bg-transparent text-4xl font-semibold outline-none placeholder:text-muted"
                  value={field.value ? formatNumber(field.value) : ''}
                  onChange={(e) => field.onChange(parseCLP(e.target.value))}
                  aria-invalid={!!formState.errors.amount}
                />
              </div>
            )}
          />
          {formState.errors.amount && <p className="mt-1 text-sm text-danger">{formState.errors.amount.message}</p>}
          <div className="mt-2 flex gap-2">
            {QUICK.map((q) => (
              <Button key={q} size="sm" variant="secondary" className="flex-1 tabular" onClick={() => setValue('amount', (amount || 0) + q, { shouldValidate: true })}>
                +{formatNumber(q)}
              </Button>
            ))}
          </div>
        </div>

        <div>
          <Label>Categoría</Label>
          <Controller
            control={control}
            name="categoryId"
            render={({ field }) => (
              <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Categoría">
                {cats.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    role="radio"
                    aria-checked={field.value === c.id}
                    onClick={() => field.onChange(c.id)}
                    className={cn(
                      'flex flex-col items-center gap-1 rounded-xl border p-2 text-center text-[11px] leading-tight transition-colors',
                      field.value === c.id ? 'border-primary bg-primary-soft' : 'border-transparent hover:bg-surface-2',
                    )}
                  >
                    <CategoryIcon category={c} size={36} />
                    <span className="line-clamp-2">{c.name}</span>
                  </button>
                ))}
              </div>
            )}
          />
          {formState.errors.categoryId && <p className="mt-1 text-sm text-danger">{formState.errors.categoryId.message}</p>}
        </div>

        {suggested?.source === 'historial' && !scan && categoryId === suggested.categoryId && (
          <p className="-mt-3 text-xs text-muted">
            Categoría elegida según tus movimientos anteriores con este comercio ({suggested.count}).
          </p>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="fecha">Fecha</Label>
            <Input id="fecha" type="date" max="2100-12-31" {...register('date')} />
          </div>
          <div>
            <Label htmlFor="nota">Nota</Label>
            <Input id="nota" placeholder="Ej: Lider, almuerzo…" maxLength={120} {...register('note')} />
          </div>
        </div>

        <div>
          <Label>Medio de pago</Label>
          <Controller
            control={control}
            name="method"
            render={({ field }) => (
              <div className="grid grid-cols-4 gap-2">
                {METHODS.map(({ value, label, icon: Icon }) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => field.onChange(value)}
                    aria-pressed={field.value === value}
                    className={cn(
                      'flex flex-col items-center gap-1 rounded-xl border py-2 text-xs transition-colors',
                      field.value === value ? 'border-primary bg-primary-soft text-text' : 'border-border text-muted hover:bg-surface-2',
                    )}
                  >
                    <Icon size={18} />
                    {label}
                  </button>
                ))}
              </div>
            )}
          />
        </div>

        {!editing && type === 'expense' && method === 'credito' && (
          <div>
            <Label>Cuotas</Label>
            <div className="grid grid-cols-6 gap-1.5">
              {[1, 2, 3, 6, 12, 24].map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCuotas(c)}
                  aria-pressed={cuotas === c}
                  className={cn('h-9 rounded-xl border text-sm font-semibold', cuotas === c ? 'border-primary bg-primary-soft' : 'border-border text-muted')}
                >
                  {c === 1 ? 'Contado' : c}
                </button>
              ))}
            </div>
            {inCuotas && amount > 0 && (
              <p className="mt-1.5 text-xs text-muted">
                {cuotas} cuotas de {formatCLP(Math.floor(amount / cuotas))}, una cada mes desde la fecha elegida. Si tienen interés, ajústalo luego en Cuentas → Cuotas.
              </p>
            )}
          </div>
        )}

        {editing?.planId && (
          <p className="flex gap-2 rounded-xl bg-surface-2 p-3 text-xs text-muted">
            <Info size={15} className="shrink-0" />
            <span>
              Es la cuota {editing.installment} de una compra en cuotas. Aquí cambias solo esta cuota; para cambiarlas todas ve a{' '}
              <Link to="/cuentas" onClick={onClose} className="font-medium text-primary">
                Cuentas → Cuotas
              </Link>
              .
            </span>
          </p>
        )}

        <div className="flex gap-2 pt-1">
          {editing && (
            <Button variant="danger" size="lg" onClick={onDelete} aria-label="Eliminar movimiento">
              <Trash2 size={18} />
            </Button>
          )}
          <Button type="submit" size="lg" className="flex-1" disabled={formState.isSubmitting}>
            {editing ? 'Guardar cambios' : inCuotas ? `Guardar en ${cuotas} cuotas` : `Guardar ${type === 'income' ? 'ingreso' : 'gasto'}`}
          </Button>
        </div>
      </form>
    </Sheet>
  );
}
