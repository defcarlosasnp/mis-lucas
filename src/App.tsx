import { createContext, lazy, Suspense, useContext, useEffect, useState } from 'react';
import { HashRouter, NavLink, Route, Routes, useNavigate } from 'react-router';
import { Toaster } from 'sonner';
import { LayoutDashboard, ListOrdered, Target, CalendarClock, Plus, Settings, WifiOff } from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { LocalNotifications } from '@capacitor/local-notifications';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/db';
import { syncReminders } from '@/lib/notify';
import { shiftMonth } from '@/lib/dates';
import { TransactionForm, type FormState } from '@/components/TransactionForm';
import { ensureSeed } from '@/db/repo';
import { currentMonth } from '@/lib/dates';
import { cn } from '@/lib/utils';
import type { Transaction, TxType } from '@/db/db';
import { useTheme, type ThemePref } from '@/hooks/useTheme';
const Inicio = lazy(() => import('@/pages/Inicio'));
const Movimientos = lazy(() => import('@/pages/Movimientos'));
const Presupuesto = lazy(() => import('@/pages/Presupuesto'));
const Ajustes = lazy(() => import('@/pages/Ajustes'));
const Cuentas = lazy(() => import('@/pages/Cuentas'));
import { SyncBadge, SyncNotices } from '@/components/SyncCard';
import { startSync } from '@/sync/store';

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
  { to: '/cuentas', label: 'Cuentas', icon: CalendarClock },
  { to: '/presupuesto', label: 'Presupuesto', icon: Target },
];

export default function App() {
  const [month, setMonth] = useState(currentMonth);
  const [form, setForm] = useState<FormState>({ open: false });
  const [theme, setTheme] = useTheme();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    ensureSeed().finally(() => {
      setReady(true);
      startSync();
    });
  }, []);

  // Atajo de escritorio: "N" abre un movimiento nuevo (si no estás escribiendo)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.key.toLowerCase() !== 'n' || e.ctrlKey || e.metaKey || e.altKey) return;
      if (el.closest('input, textarea, select, [contenteditable], [role="dialog"]')) return;
      e.preventDefault();
      setForm({ open: true, type: 'expense' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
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
        {/* Escritorio: menú lateral */}
        <aside className="fixed inset-y-0 left-0 z-20 hidden w-60 flex-col border-r border-border bg-surface px-4 py-6 lg:flex">
          <div className="mb-6 flex items-center gap-2 px-2">
            <img src="./icon.svg" alt="" className="h-9 w-9" />
            <span className="text-xl font-bold tracking-tight">Mis Lucas</span>
          </div>
          <button
            onClick={() => ctx.openNew()}
            className="mb-6 flex h-11 items-center justify-center gap-2 rounded-xl bg-primary font-medium text-primary-fg shadow-lg shadow-primary/20 transition-transform active:scale-[0.98]"
            title="Atajo: tecla N"
          >
            <Plus size={20} strokeWidth={2.5} /> Nuevo movimiento
          </button>
          <nav className="space-y-1">
            {[...NAV, { to: '/ajustes', label: 'Ajustes', icon: Settings }].map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                end
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] font-medium transition-colors',
                    isActive ? 'bg-primary-soft text-primary' : 'text-muted hover:bg-surface-2 hover:text-text',
                  )
                }
              >
                <Icon size={20} />
                {label}
              </NavLink>
            ))}
          </nav>
          <div className="mt-auto">
            <SyncBadge />
          </div>
          <p className="mt-2 flex items-start gap-2 px-3 text-xs leading-relaxed text-muted">
            <WifiOff size={15} className="mt-0.5 shrink-0" /> Funciona sin conexión.
          </p>
        </aside>

        <div className="mx-auto min-h-dvh max-w-lg pt-safe lg:ml-60 lg:max-w-none">
          <main className="px-4 pb-28 pt-4 lg:mx-auto lg:max-w-6xl lg:px-10 lg:pb-12 lg:pt-8">
            {ready && (
              <Suspense fallback={<div className="grid h-64 place-items-center text-sm text-muted">Cargando…</div>}>
              <Routes>
                <Route path="/" element={<Inicio />} />
                <Route path="/movimientos" element={<Movimientos />} />
                <Route path="/presupuesto" element={<Presupuesto />} />
                <Route path="/ajustes" element={<Ajustes />} />
                <Route path="/cuentas" element={<Cuentas />} />
              </Routes>
              </Suspense>
            )}
          </main>

          <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-surface/90 backdrop-blur pb-safe lg:hidden">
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
        <NativeBridge />
        <SyncNotices />
        <TransactionForm state={form} month={month} onClose={() => setForm((f) => ({ ...f, open: false }))} />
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

/**
 * Integración con Android/iOS (Capacitor): botón "atrás", tocar una notificación
 * y mantener programados los recordatorios de cuentas. En la web no hace nada.
 */
function NativeBridge() {
  const navigate = useNavigate();
  const bills = useLiveQuery(() => db.bills.toArray(), []);
  const payments = useLiveQuery(() => db.transactions.where('date').aboveOrEqual(`${shiftMonth(currentMonth(), -1)}-01`).filter((t) => !!t.billId).toArray(), []);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const back = CapApp.addListener('backButton', ({ canGoBack }) => {
      // Si hay una hoja abierta, se cierra; si no, se vuelve atrás o se sale
      if (document.querySelector('[role="dialog"]')) {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      } else if (canGoBack && window.location.hash !== '#/') {
        window.history.back();
      } else {
        CapApp.exitApp();
      }
    });
    const tap = LocalNotifications.addListener('localNotificationActionPerformed', (e) => {
      const ruta = (e.notification.extra as { ruta?: string } | undefined)?.ruta;
      if (ruta) navigate(ruta);
    });
    return () => {
      back.then((h) => h.remove());
      tap.then((h) => h.remove());
    };
  }, [navigate]);

  useEffect(() => {
    if (bills && payments) syncReminders(bills, payments).catch(() => {});
  }, [bills, payments]);

  return null;
}
