// Respaldo completo en un archivo JSON y restauración (reemplazando o combinando).
import type { Table } from 'dexie';
import type { MisLucasDB } from '@/db/db';
import { SYNC_TABLES, type SyncTable } from '@/sync/engine';
import { todayISO } from './dates';

export const BACKUP_VERSION = 1;

export interface Backup {
  app: 'mis-lucas';
  version: number;
  exportedAt: string;
  tables: Record<SyncTable, Record<string, unknown>[]>;
}

type Row = Record<string, unknown> & { id: string; _ts?: number; _r?: number; updatedAt?: number; createdAt?: number };

export async function createBackup(db: MisLucasDB): Promise<Backup> {
  const tables = {} as Backup['tables'];
  for (const t of SYNC_TABLES) {
    const rows = (await db.table(t).toArray()) as Row[];
    tables[t] = rows.map(({ _r, ...rest }) => {
      void _r;
      return rest;
    });
  }
  return { app: 'mis-lucas', version: BACKUP_VERSION, exportedAt: new Date().toISOString(), tables };
}

export const backupFileName = () => `mis-lucas-respaldo-${todayISO()}.json`;

/** Revisa que el archivo sea un respaldo válido de Mis Lucas; si no, lanza un error claro. */
export function parseBackup(text: string): Backup {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error('El archivo no es un respaldo válido (no es JSON).');
  }
  const b = json as Partial<Backup>;
  if (!b || b.app !== 'mis-lucas' || typeof b.version !== 'number' || !b.tables) throw new Error('Este archivo no es un respaldo de Mis Lucas.');
  if (b.version > BACKUP_VERSION) throw new Error('El respaldo es de una versión más nueva de la app. Actualízala primero.');
  for (const t of SYNC_TABLES) {
    const rows = b.tables[t] ?? [];
    if (!Array.isArray(rows)) throw new Error(`El respaldo está dañado (${t}).`);
    for (const r of rows) if (!r || typeof (r as Row).id !== 'string') throw new Error(`El respaldo está dañado (${t} sin id).`);
    b.tables[t] = rows;
  }
  for (const r of b.tables.transactions as Row[]) {
    if (typeof r.amount !== 'number' || typeof r.date !== 'string') throw new Error('El respaldo tiene movimientos dañados.');
  }
  return b as Backup;
}

export function backupSummary(b: Backup) {
  return {
    fecha: b.exportedAt.slice(0, 10),
    movimientos: b.tables.transactions.length,
    categorias: b.tables.categories.length,
    cuentas: b.tables.bills.length,
    cuotas: b.tables.plans.length,
    presupuestos: b.tables.budgets.length,
  };
}

const stamp = (r: Row) => r._ts ?? r.updatedAt ?? r.createdAt ?? 0;

export interface RestoreResult {
  added: number;
  updated: number;
  removed: number;
  kept: number;
}

/**
 * Restaura un respaldo.
 * - 'replace': los datos quedan exactamente como en el respaldo (se borra lo que no esté).
 * - 'merge': agrega lo que falta y actualiza solo si la versión del respaldo es más nueva.
 * Los cambios pasan por los hooks de sincronización, así que también llegan a la nube.
 */
export async function restoreBackup(db: MisLucasDB, backup: Backup, mode: 'replace' | 'merge'): Promise<RestoreResult> {
  const res: RestoreResult = { added: 0, updated: 0, removed: 0, kept: 0 };
  await db.transaction('rw', SYNC_TABLES.map((t) => db.table(t)), async () => {
    for (const t of SYNC_TABLES) {
      const table = db.table(t) as Table<Row, string>;
      const incoming = backup.tables[t] as Row[];
      const ids = new Set(incoming.map((r) => r.id));
      if (mode === 'replace') {
        const toRemove = (await table.toCollection().primaryKeys()).filter((id) => !ids.has(String(id)));
        await table.bulkDelete(toRemove);
        res.removed += toRemove.length;
      }
      for (const r of incoming) {
        const local = await table.get(r.id);
        const { _ts, _r, ...data } = r;
        void _r;
        if (!local) {
          await table.add({ ...data, id: r.id } as Row);
          res.added++;
        } else if (mode === 'replace' || (_ts ?? stamp(r)) > stamp(local)) {
          await table.put({ ...data, id: r.id } as Row);
          res.updated++;
        } else res.kept++;
      }
    }
  });
  return res;
}
