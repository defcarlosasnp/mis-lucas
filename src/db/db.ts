import Dexie, { type EntityTable } from 'dexie';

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

  constructor(name = 'mis-lucas') {
    super(name);
    this.version(1).stores({
      transactions: 'id, date, type, categoryId, [type+date]',
      categories: 'id, type, order',
      budgets: 'id',
      settings: 'key',
    });
  }
}

export const db = new MisLucasDB();
