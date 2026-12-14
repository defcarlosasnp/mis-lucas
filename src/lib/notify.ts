// Recordatorios de cuentas. En la app de Android/iOS (Capacitor) se programan notificaciones
// locales del sistema; en la web solo se muestran avisos dentro de la app.
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { addDays, parseISO, set } from 'date-fns';
import type { Bill, Transaction } from '@/db/db';
import { billDueDate, billOccursIn } from './commitments';
import { formatCLP } from './money';
import { monthKey, shiftMonth } from './dates';

export const isNative = () => Capacitor.isNativePlatform();

export async function notificationsEnabled() {
  if (!isNative()) return false;
  const p = await LocalNotifications.checkPermissions();
  return p.display === 'granted';
}

export async function requestNotifications() {
  if (!isNative()) return false;
  const p = await LocalNotifications.requestPermissions();
  return p.display === 'granted';
}

/** Id numérico estable por cuenta y mes (las notificaciones necesitan enteros). */
function notifId(billId: string, month: string) {
  let h = 0;
  for (const ch of `${billId}:${month}`) h = (Math.imul(h, 31) + ch.charCodeAt(0)) | 0;
  return Math.abs(h) % 2_000_000_000;
}

export interface PlannedReminder {
  id: number;
  at: Date;
  title: string;
  body: string;
}

/** Calcula los avisos de los próximos 2 meses para las cuentas no pagadas (función pura). */
export function planReminders(bills: Bill[], payments: Transaction[], now = new Date()): PlannedReminder[] {
  const paid = new Set(payments.filter((t) => t.billId).map((t) => `${t.billId}:${t.date.slice(0, 7)}`));
  const out: PlannedReminder[] = [];
  const m0 = monthKey(now);
  for (const month of [m0, shiftMonth(m0, 1)]) {
    for (const b of bills) {
      if (!b.active || !billOccursIn(b, month) || paid.has(`${b.id}:${month}`)) continue;
      const due = parseISO(billDueDate(b, month));
      const at = set(addDays(due, -b.remindDays), { hours: 10, minutes: 0, seconds: 0, milliseconds: 0 });
      if (at <= now) continue;
      const when = b.remindDays === 0 ? 'vence hoy' : b.remindDays === 1 ? 'vence mañana' : `vence en ${b.remindDays} días`;
      out.push({ id: notifId(b.id, month), at, title: `${b.name} ${when}`, body: `Monto estimado ${formatCLP(b.amount)}. Toca para marcarla como pagada.` });
    }
  }
  return out;
}

/** Reemplaza todos los avisos programados por los calculados ahora. */
export async function syncReminders(bills: Bill[], payments: Transaction[]) {
  if (!(await notificationsEnabled())) return 0;
  const pending = await LocalNotifications.getPending();
  if (pending.notifications.length) await LocalNotifications.cancel({ notifications: pending.notifications.map((n) => ({ id: n.id })) });
  const list = planReminders(bills, payments);
  if (list.length) {
    await LocalNotifications.schedule({
      notifications: list.map((r) => ({ id: r.id, title: r.title, body: r.body, schedule: { at: r.at, allowWhileIdle: true }, extra: { ruta: '/cuentas' } })),
    });
  }
  return list.length;
}
