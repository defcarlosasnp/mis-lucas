import { useMemo, useState } from 'react';
import { Search, ListOrdered, X, FileSpreadsheet } from 'lucide-react';
import { toast } from 'sonner';
import { exportExcel } from '@/components/DataTools';
import { Button } from '@/components/ui';
import { useApp } from '@/App';
import { useCategories, useMonthTransactions } from '@/hooks/data';
import { groupByDay, normalize, totals } from '@/lib/stats';
import { dayLabel } from '@/lib/dates';
import { formatCLP } from '@/lib/money';
import { Card, EmptyState, Input, Segmented } from '@/components/ui';
import { MonthSwitcher, TransactionRow } from '@/components/common';
import { CategoryIcon } from '@/components/CategoryIcon';
import { cn } from '@/lib/utils';

type Filter = 'all' | 'expense' | 'income';

export default function Movimientos() {
  const { month, setMonth, openEdit } = useApp();
  const txs = useMonthTransactions(month);
  const { byId, list } = useCategories();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [cat, setCat] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const nq = normalize(q.trim());
    return (txs ?? []).filter((t) => {
      if (filter !== 'all' && t.type !== filter) return false;
      if (cat && t.categoryId !== cat) return false;
      if (!nq) return true;
      const c = byId.get(t.categoryId);
      return normalize(`${t.note} ${c?.name ?? ''} ${t.amount}`).includes(nq);
    });
  }, [txs, q, filter, cat, byId]);

  const groups = useMemo(() => groupByDay(filtered), [filtered]);
  const sum = totals(filtered);
  const usedCats = useMemo(() => {
    const ids = new Set((txs ?? []).filter((t) => filter === 'all' || t.type === filter).map((t) => t.categoryId));
    return list.filter((c) => ids.has(c.id));
  }, [txs, list, filter]);

  if (txs === undefined) return null;

  return (
    <div className="space-y-4 animate-[fade_.3s] lg:mx-auto lg:max-w-3xl">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-1">
          <h1 className="text-xl font-bold tracking-tight">Movimientos</h1>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Exportar este mes a Excel"
            title="Exportar este mes a Excel"
            onClick={() => exportExcel('month', month).then((n) => toast.success(`Excel listo con ${n} movimientos`)).catch(() => toast.error('No se pudo generar el Excel'))}
          >
            <FileSpreadsheet size={18} />
          </Button>
        </div>
        <MonthSwitcher month={month} onChange={setMonth} />
      </header>

      <div className="relative">
        <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nota, categoría o monto" className="pl-10" aria-label="Buscar movimientos" />
        {q && (
          <button className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-muted hover:bg-surface-2" onClick={() => setQ('')} aria-label="Limpiar búsqueda">
            <X size={16} />
          </button>
        )}
      </div>

      <Segmented
        value={filter}
        onChange={(v) => {
          setFilter(v);
          setCat(null);
        }}
        options={[
          { value: 'all', label: 'Todos' },
          { value: 'expense', label: 'Gastos', tone: 'text-expense' },
          { value: 'income', label: 'Ingresos', tone: 'text-income' },
        ]}
      />

      {usedCats.length > 1 && (
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
          {usedCats.map((c) => (
            <button
              key={c.id}
              onClick={() => setCat(cat === c.id ? null : c.id)}
              className={cn(
                'flex shrink-0 items-center gap-1.5 rounded-full border py-1 pl-1 pr-3 text-sm transition-colors',
                cat === c.id ? 'border-primary bg-primary-soft' : 'border-border bg-surface',
              )}
            >
              <CategoryIcon category={c} size={24} className="rounded-full" />
              {c.name}
            </button>
          ))}
        </div>
      )}

      {filtered.length > 0 && (
        <div className="flex justify-between px-1 text-sm text-muted">
          <span>
            {filtered.length} movimiento{filtered.length === 1 ? '' : 's'}
          </span>
          <span className="tabular">
            {filter !== 'expense' && <span className="text-income">+{formatCLP(sum.income)}</span>}
            {filter === 'all' && ' · '}
            {filter !== 'income' && <span className="text-expense">−{formatCLP(sum.expense)}</span>}
          </span>
        </div>
      )}

      {groups.length === 0 ? (
        <Card>
          <EmptyState icon={<ListOrdered size={26} />} title={txs.length ? 'Nada coincide con tu búsqueda' : 'Sin movimientos este mes'}>
            {txs.length ? 'Prueba con otra palabra o quita los filtros.' : 'Los gastos e ingresos que registres aparecerán aquí.'}
          </EmptyState>
        </Card>
      ) : (
        groups.map((g) => (
          <section key={g.date}>
            <div className="mb-1 flex items-baseline justify-between px-1">
              <h2 className="text-sm font-semibold">{dayLabel(g.date)}</h2>
              {g.expense > 0 && <span className="tabular text-xs text-muted">−{formatCLP(g.expense)}</span>}
            </div>
            <Card className="px-2 py-1">
              {g.items.map((tx) => (
                <TransactionRow key={tx.id} tx={tx} category={byId.get(tx.categoryId)} onClick={() => openEdit(tx)} />
              ))}
            </Card>
          </section>
        ))
      )}
    </div>
  );
}
