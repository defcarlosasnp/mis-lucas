import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { Category, Transaction } from '@/db/db';
import { CategoryIcon } from './CategoryIcon';
import { Button } from './ui';
import { formatCLP } from '@/lib/money';
import { monthLabel, shiftMonth, currentMonth } from '@/lib/dates';
import { cn } from '@/lib/utils';
import { METHODS } from './TransactionForm';

export function MonthSwitcher({ month, onChange }: { month: string; onChange: (m: string) => void }) {
  const isCurrent = month === currentMonth();
  return (
    <div className="flex items-center">
      <Button variant="ghost" size="icon" aria-label="Mes anterior" onClick={() => onChange(shiftMonth(month, -1))}>
        <ChevronLeft size={20} />
      </Button>
      <button
        className="min-w-28 whitespace-nowrap rounded-lg px-1 py-1 text-center text-[15px] font-semibold hover:bg-surface-2"
        onClick={() => onChange(currentMonth())}
        title={isCurrent ? undefined : 'Volver al mes actual'}
      >
        {monthLabel(month)}
      </button>
      <Button variant="ghost" size="icon" aria-label="Mes siguiente" onClick={() => onChange(shiftMonth(month, 1))}>
        <ChevronRight size={20} />
      </Button>
    </div>
  );
}

export function Amount({ value, type, className }: { value: number; type?: 'income' | 'expense'; className?: string }) {
  return (
    <span className={cn('tabular font-semibold', type === 'income' && 'text-income', className)}>
      {type === 'income' ? '+' : type === 'expense' ? '−' : ''}
      {formatCLP(value)}
    </span>
  );
}

export function TransactionRow({ tx, category, onClick }: { tx: Transaction; category?: Category; onClick?: () => void }) {
  const method = METHODS.find((m) => m.value === tx.method);
  return (
    <button onClick={onClick} className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left transition-colors hover:bg-surface-2">
      <CategoryIcon category={category} />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 truncate font-medium">
          <span className="truncate">{tx.note || category?.name || 'Sin categoría'}</span>
          {tx.billId && <span className="shrink-0 rounded-full bg-surface-2 px-1.5 py-px text-[10px] font-medium text-muted">Cuenta</span>}
        </p>
        <p className="truncate text-xs text-muted">
          {tx.note ? category?.name : ''}
          {tx.note && method ? ' · ' : ''}
          {method?.label}
        </p>
      </div>
      <Amount value={tx.amount} type={tx.type} />
    </button>
  );
}
