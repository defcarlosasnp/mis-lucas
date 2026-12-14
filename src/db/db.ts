import Dexie, { type EntityTable } from 'dexie';
import { installSyncHooks } from '@/sync/engine';

export type TxType = 'expense' | 'income';
export type PayMethod = 'debito' | 'credito' | 'efectivo' | 'transferencia';

export interface Transaction {
  id: string;
  type: TxType;
  amount: number; // pesos chilenos, entero positivo
  categoryId: string;
  date: string; // 'YYYY-MM-DD'
  note: string;
  method: PayMethod;
  createdAt: number;
  updatedAt: number;
  /** Si es una cuota: compra en cuotas a la que pertenece y número de cuota (1..n). */
  planId?: string;
  installment?: number;
  /** Si es el pago de una cuenta del hogar. */
  billId?: string;
}

/** Compra en cuotas: genera un movimiento por cada cuota en su mes. */
export interface InstallmentPlan {
  id: string;
  description: string;
  categoryId: string;
  total: number; // lo que se paga en total (incluye intereses si los hay)
  count: number; // número de cuotas
  firstDate: string; // fecha de la primera cuota 'YYYY-MM-DD'
  card: string; // tarjeta (opcional, texto libre)
  createdAt: number;
}

export type BillFrequency = 'monthly' | 'semiannual' | 'yearly';

/** Cuenta del hogar que se repite cada mes (luz, agua, internet, arriendo…). */
export interface Bill {
  id: string;
  name: string;
  categoryId: string;
  amount: number; // monto estimado
  dueDay: number; // día de vencimiento 1..31
  remindDays: number; // avisar N días antes
  active: boolean;
  /** Cada cuánto se paga (por defecto mensual). */
  frequency?: BillFrequency;
  /** Mes de vencimiento (1-12) para cuentas anuales o semestrales. */
  dueMonth?: number;
  createdAt: number;
}

export interface Category {
  id: string;
  name: string;
  type: TxType;
  icon: string; // nombre de ícono (ver components/CategoryIcon)
  color: string; // hex
  order: number;
  archived: boolean;
}

/** Presupuesto mensual: id = id de categoría, o 'total' para el límite general. */
export interface Budget {
  id: string;
  amount: number;
}

export interface Setting {
  key: string;
  value: unknown;
}

export class MisLucasDB extends Dexie {
  transactions!: EntityTable<Transaction, 'id'>;
  categories!: EntityTable<Category, 'id'>;
  budgets!: EntityTable<Budget, 'id'>;
  settings!: EntityTable<Setting, 'key'>;
  plans!: EntityTable<InstallmentPlan, 'id'>;
  bills!: EntityTable<Bill, 'id'>;

  constructor(name = 'mis-lucas') {
    super(name);
    this.version(1).stores({
      transactions: 'id, date, type, categoryId, [type+date]',
      categories: 'id, type, order',
      budgets: 'id',
      settings: 'key',
    });
    // v2: cuotas y cuentas del hogar (las versiones anteriores no se editan)
    this.version(2).stores({
      transactions: 'id, date, type, categoryId, [type+date], planId, billId',
      plans: 'id, createdAt',
      bills: 'id, dueDay',
    });
    // Marca cambios y borrados para la sincronización con la nube (si hay sesión)
    installSyncHooks(this);
  }
}

export const db = new MisLucasDB();
