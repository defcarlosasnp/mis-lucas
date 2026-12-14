// UF, UTM, dólar y euro del día desde mindicador.cl (API pública, gratis y sin clave).
// Se guardan en la base local para mostrarlos sin conexión.
import { getSetting, setSetting } from '@/db/repo';

export interface Indicadores {
  uf: number;
  utm: number;
  dolar: number;
  euro: number;
  fecha: string; // fecha de los valores 'YYYY-MM-DD'
  obtenido: number; // cuándo se descargaron (ms)
}

const KEY = 'indicadores';
const URL = 'https://mindicador.cl/api';
const MAX_AGE = 6 * 60 * 60 * 1000;

interface ApiValue {
  valor: number;
  fecha: string;
}
type ApiResponse = Record<'uf' | 'utm' | 'dolar' | 'euro', ApiValue>;

export function parseIndicadores(json: ApiResponse, now = Date.now()): Indicadores {
  const v = (k: keyof ApiResponse) => {
    const n = Number(json[k]?.valor);
    if (!Number.isFinite(n) || n <= 0) throw new Error(`Valor inválido para ${k}`);
    return n;
  };
  return { uf: v('uf'), utm: v('utm'), dolar: v('dolar'), euro: v('euro'), fecha: String(json.uf.fecha).slice(0, 10), obtenido: now };
}

export async function cachedIndicadores() {
  return getSetting<Indicadores | null>(KEY, null);
}

/** Devuelve los valores guardados y, si están viejos, intenta actualizarlos. */
export async function refreshIndicadores(force = false, fetcher: typeof fetch = fetch): Promise<Indicadores | null> {
  const cached = await cachedIndicadores();
  if (!force && cached && Date.now() - cached.obtenido < MAX_AGE) return cached;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    const res = await fetcher(URL, { signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) throw new Error(String(res.status));
    const fresh = parseIndicadores(await res.json());
    await setSetting(KEY, fresh);
    return fresh;
  } catch {
    return cached; // sin conexión: se usan los últimos valores conocidos
  }
}
