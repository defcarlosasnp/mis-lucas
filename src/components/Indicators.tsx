import { useState } from 'react';
import { RefreshCw, ArrowDownUp } from 'lucide-react';
import { useIndicadores } from '@/hooks/useIndicadores';
import { Card, CardTitle, Input, Label, Segmented, Sheet } from './ui';
import { formatCLP } from '@/lib/money';
import { dayLabel } from '@/lib/dates';
import { cn } from '@/lib/utils';

type Unit = 'uf' | 'dolar' | 'utm' | 'euro';
const UNITS: { value: Unit; label: string; decimals: number }[] = [
  { value: 'uf', label: 'UF', decimals: 2 },
  { value: 'dolar', label: 'Dólar', decimals: 2 },
  { value: 'euro', label: 'Euro', decimals: 2 },
  { value: 'utm', label: 'UTM', decimals: 0 },
];

const fmtValor = (n: number, d: number) => `$${n.toLocaleString('es-CL', { minimumFractionDigits: d, maximumFractionDigits: d })}`;

/** UF, dólar y UTM del día, con conversor. Funciona sin conexión con los últimos valores. */
export function Indicators() {
  const { data, loading, refresh } = useIndicadores();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Card className="p-3">
        <div className="flex items-center justify-between px-1">
          <CardTitle>Indicadores {data ? `· ${dayLabel(data.fecha).toLowerCase()}` : ''}</CardTitle>
          <button onClick={() => refresh()} aria-label="Actualizar indicadores" className="rounded-lg p-1.5 text-muted hover:bg-surface-2">
            <RefreshCw size={15} className={cn(loading && 'animate-spin')} />
          </button>
        </div>
        {data ? (
          <button onClick={() => setOpen(true)} className="mt-1 grid w-full grid-cols-3 gap-2 text-left">
            {UNITS.filter((u) => u.value !== 'euro').map((u) => (
              <div key={u.value} className="rounded-xl bg-surface-2 px-3 py-2">
                <p className="text-[11px] text-muted">{u.label}</p>
                <p className="tabular text-sm font-semibold">{fmtValor(data[u.value], 0)}</p>
              </div>
            ))}
          </button>
        ) : (
          <p className="px-1 py-2 text-sm text-muted">{loading ? 'Cargando…' : 'Conéctate a internet una vez para ver UF, dólar y UTM.'}</p>
        )}
      </Card>
      {data && <Converter open={open} onClose={() => setOpen(false)} values={data} />}
    </>
  );
}

function Converter({ open, onClose, values }: { open: boolean; onClose: () => void; values: Record<Unit, number> & { fecha: string } }) {
  const [unit, setUnit] = useState<Unit>('uf');
  const [toPesos, setToPesos] = useState(true);
  const [text, setText] = useState('1');
  const rate = values[unit];
  const n = Number(text.replace(/\./g, '').replace(',', '.')) || 0;
  const result = toPesos ? formatCLP(n * rate) : `${(n / rate).toLocaleString('es-CL', { maximumFractionDigits: 4 })} ${UNITS.find((u) => u.value === unit)!.label}`;
  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()} title="Conversor" description={`Valores del ${values.fecha.split('-').reverse().join('-')} (mindicador.cl)`}>
      <div className="space-y-4">
        <Segmented value={unit} onChange={setUnit} options={UNITS.map((u) => ({ value: u.value, label: u.label }))} />
        <div>
          <Label htmlFor="conv">{toPesos ? `Cantidad en ${UNITS.find((u) => u.value === unit)!.label}` : 'Cantidad en pesos'}</Label>
          <div className="flex gap-2">
            <Input id="conv" inputMode="decimal" className="tabular text-lg" value={text} onChange={(e) => setText(e.target.value.replace(/[^\d.,]/g, ''))} />
            <button onClick={() => setToPesos(!toPesos)} aria-label="Invertir conversión" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-surface-2">
              <ArrowDownUp size={18} />
            </button>
          </div>
        </div>
        <div className="rounded-2xl bg-primary-soft p-4 text-center">
          <p className="text-xs text-muted">Equivale a</p>
          <p className="tabular text-3xl font-bold">{result}</p>
          <p className="mt-1 text-xs text-muted">1 {UNITS.find((u) => u.value === unit)!.label} = {fmtValor(rate, 2)}</p>
        </div>
      </div>
    </Sheet>
  );
}
