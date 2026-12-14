import type { Category, TxType } from './db';

type Seed = [id: string, name: string, icon: string, color: string];

const EXPENSE: Seed[] = [
  ['supermercado', 'Supermercado', 'cart', '#22a06b'],
  ['comida', 'Comida y delivery', 'utensils', '#f0883e'],
  ['transporte', 'Transporte', 'bus', '#3b82f6'],
  ['hogar', 'Hogar y arriendo', 'home', '#8b5cf6'],
  ['cuentas', 'Cuentas básicas', 'zap', '#eab308'],
  ['salud', 'Salud', 'heart', '#ef4444'],
  ['educacion', 'Educación', 'graduation', '#0ea5e9'],
  ['ropa', 'Ropa', 'shirt', '#ec4899'],
  ['entretencion', 'Entretención', 'gamepad', '#a855f7'],
  ['suscripciones', 'Suscripciones', 'repeat', '#14b8a6'],
  ['tecnologia', 'Tecnología', 'smartphone', '#64748b'],
  ['mascotas', 'Mascotas', 'paw', '#d97706'],
  ['regalos', 'Regalos', 'gift', '#f43f5e'],
  ['otros-gastos', 'Otros gastos', 'more', '#78716c'],
];

const INCOME: Seed[] = [
  ['sueldo', 'Sueldo', 'briefcase', '#16a34a'],
  ['honorarios', 'Boletas de honorarios', 'laptop', '#0d9488'],
  ['ventas', 'Ventas', 'store', '#2563eb'],
  ['reembolsos', 'Reembolsos', 'undo', '#7c3aed'],
  ['otros-ingresos', 'Otros ingresos', 'piggy', '#65a30d'],
];

const build = (list: Seed[], type: TxType): Category[] =>
  list.map(([id, name, icon, color], order) => ({ id, name, icon, color, type, order, archived: false }));

export const DEFAULT_CATEGORIES: Category[] = [...build(EXPENSE, 'expense'), ...build(INCOME, 'income')];
