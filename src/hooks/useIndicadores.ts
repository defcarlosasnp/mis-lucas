import { useEffect, useState } from 'react';
import { cachedIndicadores, refreshIndicadores, type Indicadores } from '@/lib/indicadores';

/** Valores guardados al instante y, en segundo plano, los del día si hay conexión. */
export function useIndicadores() {
  const [data, setData] = useState<Indicadores | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let alive = true;
    cachedIndicadores().then((c) => alive && c && setData(c));
    refreshIndicadores()
      .then((v) => alive && v && setData(v))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []);
  const refresh = async () => {
    setLoading(true);
    const v = await refreshIndicadores(true);
    if (v) setData(v);
    setLoading(false);
    return v;
  };
  return { data, loading, refresh };
}
