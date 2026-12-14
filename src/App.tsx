import { createContext, useContext, useEffect, useState } from 'react';
import { HashRouter, NavLink, Route, Routes } from 'react-router';
import { Toaster } from 'sonner';
import { LayoutDashboard, ListOrdered, Target, Settings, Plus } from 'lucide-react';
import { TransactionForm, type FormState } from '@/components/TransactionForm';
import { ensureSeed } from '@/db/repo';
import { currentMonth } from '@/lib/dates';
import { cn } from '@/lib/utils';
import type { Transaction, TxType } from '@/db/db';
import { useTheme, type ThemePref } from '@/hooks/useTheme';
import Inicio from '@/pages/Inicio';
import Movimientos from '@/pages/Movimientos';
import Presupuesto from '@/pages/Presupuesto';
import Ajustes from '@/pages/Ajustes';

interface AppCtx {
  month: string;
  setMonth: (m: string) => void;
  openNew: (type?: TxType) => void;
  openEdit: (tx: Transaction) => void;
  theme: ThemePref;
  setTheme: (t: ThemePref) => void;
}
const Ctx = createContext<AppCtx | null>(null);
export const useApp = () => useContext(Ctx)!;

const NAV = [
  { to: '/', label: 'Inicio', icon: LayoutDashboard },
  { to: '/movimientos', label: 'Movimientos', icon: ListOrdered },
  { to: '/presupuesto', label: 'Presupuesto', icon: Target },
  { to: '/ajustes', label: 'Ajustes', icon: Settings },
];

export default function App() {
  const [month, setMonth] = useState(currentMonth);
  const [form, setForm] = useState<FormState>({ open: false });
  const [theme, setTheme] = useTheme();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    ensureSeed().finally(() => setReady(true));
  }, []);

  const ctx: AppCtx = {
    month,
    setMonth,
    openNew: (type = 'expense') => setForm({ open: true, type }),
    openEdit: (tx) => setForm({ open: true, editing: tx }),
    theme,
    setTheme,
  };

  return (
    <Ctx.Provider value={ctx}>
      <HashRouter>
        <div className="mx-auto min-h-dvh max-w-lg pt-safe">
          <main className="px-4 pb-28 pt-4">
            {ready && (
              <Routes>
                <Route path="/" element={<Inicio />} />
                <Route path="/movimientos" element={<Movimientos />} />
                <Route path="/presupuesto" element={<Presupuesto />} />
                <Route path="/ajustes" element={<Ajustes />} />
              </Routes>
            )}
          </main>

          <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-surface/90 backdrop-blur pb-safe">
            <div className="mx-auto grid max-w-lg grid-cols-5 items-end">
              {NAV.slice(0, 2).map((n) => (
                <NavItem key={n.to} {...n} />
              ))}
              <div className="flex justify-center">
                <button
                  onClick={() => ctx.openNew()}
                  aria-label="Agregar movimiento"
                  className="-mt-5 mb-2 grid h-14 w-14 place-items-center rounded-2xl bg-primary text-primary-fg shadow-lg shadow-primary/30 ring-4 ring-bg transition-transform active:scale-95"
                >
                  <Plus size={28} strokeWidth={2.5} />
                </button>
              </div>
              {NAV.slice(2).map((n) => (
                <NavItem key={n.to} {...n} />
              ))}
            </div>
          </nav>
        </div>
        <TransactionForm state={form} onClose={() => setForm((f) => ({ ...f, open: false }))} />
        <Toaster position="top-center" theme={theme === 'system' ? 'system' : theme} richColors closeButton />
      </HashRouter>
    </Ctx.Provider>
  );
}

function NavItem({ to, label, icon: Icon }: (typeof NAV)[number]) {
  return (
    <NavLink
      to={to}
      end
      className={({ isActive }) =>
        cn('flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-medium transition-colors', isActive ? 'text-primary' : 'text-muted hover:text-text')
      }
    >
      <Icon size={22} />
      {label}
    </NavLink>
  );
}
