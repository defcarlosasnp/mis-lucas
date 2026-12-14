// Categorización que aprende: sugiere la categoría según lo que el usuario eligió antes
// para el mismo comercio (en sus propios movimientos, que además se sincronizan).
import type { Transaction } from '@/db/db';
import { normalize } from './stats';

/** Clave del comercio a partir de una nota: sin tildes, sin números ni "(2/6)" de cuotas. */
export function merchantKey(note: string) {
  return normalize(note)
    .replace(/\(\d+\/\d+\)/g, '')
    .replace(/[^a-z& ]/g, ' ')
    .replace(/\b(s ?a|spa|ltda|limitada|chile|sucursal|local)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface Suggestion {
  categoryId: string;
  /** Cuántas veces se usó esa categoría con este comercio. */
  count: number;
  source: 'historial' | 'diccionario';
}

/**
 * Busca movimientos con un comercio parecido y devuelve la categoría más usada,
 * dando más peso a los recientes. Si no hay historial, usa la pista del diccionario.
 */
export function suggestCategory(note: string, history: Transaction[], hint?: string, today = new Date()): Suggestion | undefined {
  const key = merchantKey(note);
  if (key.length >= 3) {
    const score = new Map<string, { s: number; n: number }>();
    for (const t of history) {
      if (t.type !== 'expense' || !t.note) continue;
      const k = merchantKey(t.note);
      if (!k || !(k === key || k.startsWith(`${key} `) || key.startsWith(`${k} `))) continue;
      const days = Math.max(0, (today.getTime() - new Date(t.date).getTime()) / 86_400_000);
      const w = 1 / (1 + days / 90); // los últimos meses pesan más
      const e = score.get(t.categoryId) ?? { s: 0, n: 0 };
      e.s += w;
      e.n += 1;
      score.set(t.categoryId, e);
    }
    const best = [...score.entries()].sort((a, b) => b[1].s - a[1].s)[0];
    if (best) return { categoryId: best[0], count: best[1].n, source: 'historial' };
  }
  return hint ? { categoryId: hint, count: 0, source: 'diccionario' } : undefined;
}
