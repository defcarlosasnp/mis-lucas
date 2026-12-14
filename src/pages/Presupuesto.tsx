import { useMemo, useState } from 'react';
import { Target, Plus, Pencil } from 'lucide-react';
import { useApp } from '@/App';
import { useBudgets, useCategories, useLastMonths, useMonthTransactions } from '@/hooks/data';
import { budgetStatus, byCategory, totals } from '@/lib/stats';
import { formatCLP, formatNumber, parseCLP } from '@/lib/money';
import { monthProgress, shiftMonth } from '@/lib/dates';
import { setBudget } from '@/db/repo';
import { Button, Card, CardTitle, Progress, Sheet, Label } from '@/components/ui';
import { MonthSwitcher } from '@/components/common';
import { CategoryIcon } from '@/components/CategoryIcon';
import { cn } from '@/lib/utils';

interface Editing {
  id: string;
  name: string;
  current: number;
  suggestion: number;
}

export default function Presupuesto() {
  const { month, setMonth } = useApp();
  const txs = useMonthTransactions(month);
  const budgets = useBudgets();
  const { list, byId } = useCategories();
  const { txs: hist } = useLastMonths(shiftMonth(month, -1), 3);
  const [editing, setEditing] = useState<Editing | null>(null);

  const spentBy = useMemo(() => new Map(byCategory(txs ?? [], 'expense').map((c) => [c.categoryId, c.total])), [txs]);
  // Promedio de los 3 meses anteriores: sugerencia de límite
  const avgBy = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of byCategory(hist ?? [], 'expense')) m.set(c.categoryId, Math.round(c.total / 3 / 1000) * 1000);
    m.set('total', Math.round(totals(hist ?? []).expense / 3 / 1000) * 1000);
    return m;
  }, [hist]);

  if (txs === undefined || budgets === undefined) return null;

  const statuses = new Map(budgetStatus(budgets, txs).map((s) => [s.id, s]));
  const total = statuses.get('total');
  const prog = monthProgress(month);
  const expenseCats = list.filter((c) => c.type === 'expense' && !c.archived);
  const withBudget = expenseCats.filter((c) => statuses.has(c.id));
  const without = expenseCats.filter((c) => !statuses.has(c.id));
  const assigned = withBudget.reduce((s, c) => s + (statuses.get(c.id)?.limit ?? 0), 0);

  const open = (id: string, name: string) =>
    setEditing({ id, name, current: statuses.get(id)?.limit ?? 0, suggestion: avgBy.get(id) ?? 0 });

  return (
    <div className="space-y-4 animate-[fade_.3s] lg:mx-auto lg:max-w-3xl">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-bold tracking-tight">Presupuesto</h1>
        <MonthSwitcher month={month} onChange={setMonth} />
      </header>

      <Card>
        <div className="flex items-start justify-between">
          <div>
            <CardTitle>Límite mensual total</CardTitle>
            {total ? (
              <p className="tabular mt-1">
                <span className="text-2xl font-bold">{formatCLP(total.spent)}</span>
                <span className="text-muted"> de {formatCLP(total.limit)}</span>
              </p>
            ) : (
              <p className="mt-1 text-sm text-muted">Sin límite definido</p>
            )}
          </div>
          <Button size="sm" variant="secondary" onClick={() => open('total', 'Límite mensual total')}>
            {total ? <Pencil size={15} /> : <Plus size={15} />}
            {total ? 'Editar' : 'Definir'}
          </Button>
        </div>
        {total && (
          <>
            <Progress className="mt-3" value={total.ratio} tone={total.state} />
            <div className="mt-2 flex justify-between text-xs text-muted">
              <span>{Math.round(total.ratio * 100)}% usado</span>
              {prog.current && <span>Quedan {prog.total - prog.elapsed + 1} días</span>}
            </div>
            {assigned > total.limit && (
              <p className="mt-2 rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning">
                Los límites por categoría suman {formatCLP(assigned)}, más que tu límite total.
              </p>
            )}
          </>
        )}
      </Card>

      <section>
        <h2 className="mb-2 px-1 text-sm font-semibold text-muted">Por categoría</h2>
        {withBudget.length === 0 ? (
          <Card className="text-center text-sm text-muted">
            <Target className="mx-auto mb-2 text-primary" />
            Ponle un límite a las categorías donde más gastas, como supermercado o delivery.
          </Card>
        ) : (
          <Card className="space-y-4">
            {withBudget.map((c) => {
              const s = statuses.get(c.id)!;
              return (
                <button key={c.id} onClick={() => open(c.id, c.name)} className="block w-full text-left">
                  <div className="flex items-center gap-3">
                    <CategoryIcon category={c} size={36} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="truncate font-medium">{c.name}</span>
                        <span className="tabular shrink-0 text-sm">
                          {formatCLP(s.spent)} <span className="text-muted">/ {formatCLP(s.limit)}</span>
                        </span>
                      </div>
                      <Progress className="mt-1.5" value={s.ratio} tone={s.state} />
                      <p className={cn('mt-1 text-xs', s.state === 'over' ? 'text-danger' : s.state === 'warn' ? 'text-warning' : 'text-muted')}>
                        {s.state === 'over' ? `Excedido por ${formatCLP(-s.remaining)}` : `Disponible ${formatCLP(s.remaining)}`}
                      </p>
                    </div>
                  </div>
                </button>
              );
            })}
          </Card>
        )}
      </section>

      {without.length > 0 && (
        <section>
          <h2 className="mb-2 px-1 text-sm font-semibold text-muted">Sin límite</h2>
          <Card className="px-2 py-1">
            {without.map((c) => {
              const spent = spentBy.get(c.id) ?? 0;
              return (
                <button key={c.id} onClick={() => open(c.id, c.name)} className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-surface-2">
                  <CategoryIcon category={c} size={32} />
                  <span className="min-w-0 flex-1 truncate">{c.name}</span>
                  <span className="tabular text-sm text-muted">{spent ? formatCLP(spent) : ''}</span>
                  <Plus size={16} className="text-primary" />
                </button>
              );
            })}
          </Card>
        </section>
      )}

      <BudgetSheet editing={editing} icon={editing && editing.id !== 'total' ? byId.get(editing.id) : undefined} onClose={() => setEditing(null)} />
    </div>
  );
}

function BudgetSheet({ editing, icon, onClose }: { editing: Editing | null; icon?: Parameters<typeof CategoryIcon>[0]['category']; onClose: () => void }) {
  const [value, setValue] = useState(0);
  const [lastId, setLastId] = useState<string | null>(null);
  if (editing && editing.id !== lastId) {
    setLastId(editing.id);
    setValue(editing.current);
  }
  const save = async (amount: number) => {
    if (!editing) return;
    await setBudget(editing.id, amount);
    onClose();
  };
  return (
    <Sheet open={!!editing} onOpenChange={(o) => !o && onClose()} title={editing?.name ?? ''} description="Límite que se repite cada mes.">
      {editing && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save(value);
          }}
          className="space-y-4"
        >
          <div className="flex items-center gap-3">
            {icon && <CategoryIcon category={icon} size={44} />}
            <div className="flex flex-1 items-baseline rounded-2xl bg-surface-2 px-4 py-2">
              <span className="mr-1 text-2xl font-semibold text-primary">$</span>
              <input
                autoFocus
                inputMode="numeric"
                aria-label="Monto del límite"
                className="tabular w-full bg-transparent text-3xl font-semibold outline-none"
                placeholder="0"
                value={value ? formatNumber(value) : ''}
                onChange={(e) => setValue(parseCLP(e.target.value))}
              />
            </div>
          </div>
          {editing.suggestion > 0 && (
            <div>
              <Label>Sugerencia</Label>
              <button type="button" onClick={() => setValue(editing.suggestion)} className="w-full rounded-xl border border-dashed border-primary/60 bg-primary-soft px-3 py-2 text-left text-sm">
                Promedio de tus últimos 3 meses: <b className="tabular">{formatCLP(editing.suggestion)}</b>
              </button>
            </div>
          )}
          {value > 0 && (
            <p className="text-sm text-muted">
              Son unos <b className="tabular text-text">{formatCLP(Math.round(value / 30))}</b> por día.
              {' '}La barra se pone amarilla al 80% y roja si te pasas.
            </p>
          )}
          <div className="flex gap-2">
            {editing.current > 0 && (
              <Button variant="danger" size="lg" onClick={() => save(0)}>
                Quitar límite
              </Button>
            )}
            <Button type="submit" size="lg" className="flex-1" disabled={value <= 0}>
              Guardar
            </Button>
          </div>
        </form>
      )}
    </Sheet>
  );
}
