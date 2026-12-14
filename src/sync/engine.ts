// Motor de sincronización "primero local" (independiente de Supabase para poder probarlo).
//
// - Cada registro lleva `_ts`: momento de su último cambio en este equipo (ms).
// - Los borrados se anotan en una cola (localStorage) para avisar al servidor.
// - Subir: todo lo cambiado desde la última subida + los borrados pendientes.
// - Bajar: lo que llegó al servidor desde la última bajada; se aplica solo si es más
//   reciente que lo local ("gana el último cambio").
import type { Table } from 'dexie';
import type { MisLucasDB } from '@/db/db';

export const SYNC_TABLES = ['transactions', 'categories', 'budgets', 'plans', 'bills'] as const;
export type SyncTable = (typeof SYNC_TABLES)[number];

export interface RemoteRow {
  tbl: SyncTable;
  id: string;
  data: Record<string, unknown> | null;
  updated_at: number;
  deleted: boolean;
  server_at?: string;
}

/** Conexión con el servidor (Supabase en producción, un doble en las pruebas). */
export interface Transport {
  push(rows: RemoteRow[]): Promise<void>;
  /** Filas con server_at > since (ISO), ordenadas por server_at, de a `limit`. */
  pull(since: string, limit: number): Promise<RemoteRow[]>;
}

/** `_ts`: último cambio (ms). `_r`: 1 si la última versión vino de la nube (no hay que subirla). */
type Stamped = { _ts?: number; _r?: number; updatedAt?: number; createdAt?: number };

// ── Estado del módulo ──
let applyingRemote = false;
let activeUser: string | null = null;
const listeners = new Set<() => void>();

/** Usuario con sincronización activa (null = sin sesión: no se anotan borrados). */
export function setSyncUser(id: string | null) {
  activeUser = id;
}
export function onLocalChange(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
const notify = () => listeners.forEach((fn) => setTimeout(fn, 0));

// ── Cola de borrados (fuera de IndexedDB para poder escribirla desde los hooks) ──
interface Deletion {
  t: SyncTable;
  id: string;
  at: number;
}
const delKey = (dbName: string) => `mis-lucas/sync/${dbName}/borrados`;
export function pendingDeletions(dbName = 'mis-lucas'): Deletion[] {
  try {
    return JSON.parse(localStorage.getItem(delKey(dbName)) ?? '[]');
  } catch {
    return [];
  }
}
function saveDeletions(dbName: string, list: Deletion[]) {
  try {
    localStorage.setItem(delKey(dbName), JSON.stringify(list));
  } catch {
    /* sin almacenamiento */
  }
}
export function queueDeletion(dbName: string, t: SyncTable, id: string) {
  if (!activeUser) return;
  saveDeletions(dbName, [...pendingDeletions(dbName).filter((d) => !(d.t === t && d.id === id)), { t, id, at: Date.now() }]);
}

/** Marca los cambios locales con `_ts` y anota los borrados. Se instala una vez. */
export function installSyncHooks(db: MisLucasDB) {
  for (const t of SYNC_TABLES) {
    const table = db.table(t) as Table<Stamped, string>;
    table.hook('creating', (_pk, obj) => {
      if (applyingRemote) return;
      obj._ts = Date.now();
      obj._r = 0;
      notify();
    });
    table.hook('updating', () => {
      if (applyingRemote) return undefined;
      notify();
      return { _ts: Date.now(), _r: 0 };
    });
    table.hook('deleting', (pk) => {
      if (applyingRemote) return;
      queueDeletion(db.name, t, String(pk));
      notify();
    });
  }
}

// ── Marcas de agua por usuario ──
const key = (dbName: string, user: string, what: 'push' | 'pull') => `mis-lucas/sync/${dbName}/${user}/${what}`;
function getMark(dbName: string, user: string, what: 'push' | 'pull') {
  try {
    return localStorage.getItem(key(dbName, user, what));
  } catch {
    return null;
  }
}
function setMark(dbName: string, user: string, what: 'push' | 'pull', v: string) {
  try {
    localStorage.setItem(key(dbName, user, what), v);
  } catch {
    /* sin almacenamiento */
  }
}
export function resetSyncMarks(user: string, dbName = 'mis-lucas') {
  try {
    localStorage.removeItem(key(dbName, user, 'push'));
    localStorage.removeItem(key(dbName, user, 'pull'));
  } catch {
    /* sin almacenamiento */
  }
}

const stampOf = (o: Stamped) => o._ts ?? o.updatedAt ?? o.createdAt ?? 1;

export interface SyncResult {
  pushed: number;
  pulled: number;
}

/** Una vuelta completa: subir cambios locales y bajar los remotos. */
export async function syncOnce(db: MisLucasDB, transport: Transport, user: string): Promise<SyncResult> {
  // 1) Subir
  const N = db.name;
  const lastPush = Number(getMark(N, user, 'push') ?? 0);
  const startedAt = Date.now();
  const rows: RemoteRow[] = [];
  for (const t of SYNC_TABLES) {
    const table = db.table(t) as Table<Stamped & { id: string }, string>;
    const changed = await table.filter((o) => !o._r && (lastPush === 0 || (o._ts ?? 0) > lastPush)).toArray();
    for (const o of changed) {
      const { _ts, _r, ...data } = o;
      void _ts;
      void _r;
      rows.push({ tbl: t, id: o.id, data, updated_at: stampOf(o), deleted: false });
    }
  }
  const dels = pendingDeletions(N);
  for (const d of dels) rows.push({ tbl: d.t, id: d.id, data: null, updated_at: d.at, deleted: true });
  for (let i = 0; i < rows.length; i += 500) await transport.push(rows.slice(i, i + 500));
  // Solo se quitan de la cola los borrados que efectivamente se subieron
  const sent = new Set(dels.map((d) => `${d.t}:${d.id}:${d.at}`));
  saveDeletions(N, pendingDeletions(N).filter((d) => !sent.has(`${d.t}:${d.id}:${d.at}`)));
  setMark(N, user, 'push', String(startedAt - 1));

  // 2) Bajar (con 1 minuto de traslape: aplicar dos veces lo mismo no hace daño)
  const lastPull = getMark(N, user, 'pull');
  let since = lastPull ? new Date(new Date(lastPull).getTime() - 60_000).toISOString() : '1970-01-01T00:00:00Z';
  let pulled = 0;
  let newest = lastPull ?? since;
  for (;;) {
    const batch = await transport.pull(since, 1000);
    if (!batch.length) break;
    pulled += await applyRemote(db, batch);
    const last = batch[batch.length - 1].server_at!;
    if (last > newest) newest = last;
    if (batch.length < 1000 || last === since) break;
    since = last;
  }
  setMark(N, user, 'pull', newest);
  return { pushed: rows.length, pulled };
}

/** Aplica filas remotas a la base local respetando "gana el último cambio". */
export async function applyRemote(db: MisLucasDB, rows: RemoteRow[]) {
  let applied = 0;
  const tables = SYNC_TABLES.map((t) => db.table(t));
  await db.transaction('rw', tables, async () => {
    applyingRemote = true;
    try {
      for (const r of rows) {
        if (!SYNC_TABLES.includes(r.tbl)) continue;
        const table = db.table(r.tbl) as Table<Stamped & { id: string }, string>;
        const local = await table.get(r.id);
        if (local && stampOf(local) > r.updated_at) continue; // lo local es más nuevo
        if (r.deleted) {
          if (local) {
            await table.delete(r.id);
            applied++;
          }
        } else if (r.data) {
          await table.put({ ...(r.data as object), id: r.id, _ts: r.updated_at, _r: 1 } as Stamped & { id: string });
          applied++;
        }
      }
    } finally {
      applyingRemote = false;
    }
  });
  return applied;
}
