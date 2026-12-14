import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { MisLucasDB } from '@/db/db';
import { syncOnce, setSyncUser, queueDeletion, pendingDeletions, type RemoteRow, type Transport } from './engine';

// localStorage mínimo para Node
const mem = new Map<string, string>();
globalThis.localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(),
  key: () => null,
  length: 0,
} as Storage;

/** Servidor falso con las mismas reglas que push_records: gana el updated_at mayor. */
function fakeServer() {
  const rows = new Map<string, RemoteRow & { server_at: string }>();
  let clock = Date.parse('2026-12-14T12:00:00Z');
  const transport: Transport = {
    async push(batch) {
      for (const r of batch) {
        const k = `${r.tbl}:${r.id}`;
        const cur = rows.get(k);
        if (cur && cur.updated_at > r.updated_at) continue;
        rows.set(k, { ...r, data: r.deleted ? null : r.data, server_at: new Date(++clock).toISOString() });
      }
    },
    async pull(since, limit) {
      return [...rows.values()].filter((r) => r.server_at > since).sort((a, b) => a.server_at.localeCompare(b.server_at)).slice(0, limit);
    },
  };
  return { rows, transport };
}

const tx = (id: string, amount: number) => ({
  id, type: 'expense' as const, amount, categoryId: 'comida', date: '2026-12-10', note: '', method: 'debito' as const, createdAt: 1, updatedAt: 1,
});
const wait = (ms = 5) => new Promise((r) => setTimeout(r, ms));

let a: MisLucasDB;
let b: MisLucasDB;
beforeEach(async () => {
  mem.clear();
  a = new MisLucasDB(`equipo-a-${Math.random()}`);
  b = new MisLucasDB(`equipo-b-${Math.random()}`);
  await a.open();
  await b.open();
  setSyncUser('u1');
});

describe('sincronización entre dos equipos', () => {
  it('lo creado en un equipo aparece en el otro', async () => {
    const s = fakeServer();
    await a.transactions.add(tx('t1', 5000));
    await a.bills.add({ id: 'luz', name: 'Luz', categoryId: 'cuentas', amount: 30000, dueDay: 20, remindDays: 2, active: true, createdAt: 1 });
    const r = await syncOnce(a, s.transport, 'u1');
    expect(r.pushed).toBe(2);
    await syncOnce(b, s.transport, 'u1');
    expect((await b.transactions.get('t1'))?.amount).toBe(5000);
    expect((await b.bills.get('luz'))?.name).toBe('Luz');
  });

  it('solo se sube lo que cambió desde la última vez', async () => {
    const s = fakeServer();
    await a.transactions.bulkAdd([tx('t1', 1), tx('t2', 2)]);
    await syncOnce(a, s.transport, 'u1');
    await wait();
    await a.transactions.update('t2', { amount: 20 });
    const r = await syncOnce(a, s.transport, 'u1');
    expect(r.pushed).toBe(1);
  });

  it('gana el cambio más reciente', async () => {
    const s = fakeServer();
    await a.transactions.add(tx('t1', 100));
    await syncOnce(a, s.transport, 'u1');
    await syncOnce(b, s.transport, 'u1');
    await a.transactions.update('t1', { amount: 200 }); // primero en A
    await wait(10);
    await b.transactions.update('t1', { amount: 300 }); // después en B
    await syncOnce(b, s.transport, 'u1');
    await syncOnce(a, s.transport, 'u1'); // A sube su cambio viejo: el servidor lo rechaza
    await syncOnce(a, s.transport, 'u1');
    await syncOnce(b, s.transport, 'u1');
    expect((await a.transactions.get('t1'))?.amount).toBe(300);
    expect((await b.transactions.get('t1'))?.amount).toBe(300);
  });

  it('los borrados se propagan', async () => {
    const s = fakeServer();
    await a.transactions.bulkAdd([tx('t1', 1), tx('t2', 2)]);
    await syncOnce(a, s.transport, 'u1');
    await syncOnce(b, s.transport, 'u1');
    await wait();
    await b.transactions.delete('t1');
    expect(pendingDeletions(b.name).length).toBe(1);
    await syncOnce(b, s.transport, 'u1');
    expect(pendingDeletions(b.name).length).toBe(0);
    await syncOnce(a, s.transport, 'u1');
    expect(await a.transactions.get('t1')).toBeUndefined();
    expect(await a.transactions.get('t2')).toBeDefined();
  });

  it('lo bajado de la nube no se vuelve a subir como cambio local', async () => {
    const s = fakeServer();
    await a.transactions.add(tx('t1', 1));
    await syncOnce(a, s.transport, 'u1');
    await syncOnce(b, s.transport, 'u1');
    await wait();
    const r = await syncOnce(b, s.transport, 'u1');
    expect(r.pushed).toBe(0);
  });

  it('un cambio local sobre un dato bajado sí se sube', async () => {
    const s = fakeServer();
    await a.transactions.add(tx('t1', 1));
    await syncOnce(a, s.transport, 'u1');
    await syncOnce(b, s.transport, 'u1');
    await wait();
    await b.transactions.update('t1', { amount: 99 });
    expect((await syncOnce(b, s.transport, 'u1')).pushed).toBe(1);
    await syncOnce(a, s.transport, 'u1');
    expect((await a.transactions.get('t1'))?.amount).toBe(99);
  });

  it('sin sesión no se anotan borrados', async () => {
    setSyncUser(null);
    queueDeletion(a.name, 'transactions', 'x');
    expect(pendingDeletions(a.name)).toEqual([]);
  });
});
