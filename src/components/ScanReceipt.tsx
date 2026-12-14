import { useRef, useState } from 'react';
import { Camera, Images, ChevronDown, CircleAlert, CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';
import { readReceipt } from '@/lib/ocr';
import { parseReceipt, type ReceiptData } from '@/lib/receipt';
import { formatCLP } from '@/lib/money';
import { cn } from '@/lib/utils';

export interface ScanOutcome extends ReceiptData {
  text: string;
  preview: string;
}

/** Botón para fotografiar o elegir una boleta y leerla en el dispositivo. */
export function ScanReceipt({ onResult }: { onResult: (r: ScanOutcome) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<{ p: number; stage: string; preview: string } | null>(null);

  const onFile = async (file?: File) => {
    if (!file) return;
    const preview = URL.createObjectURL(file);
    setBusy({ p: 0, stage: 'Mejorando la imagen', preview });
    try {
      const { text } = await readReceipt(file, (p, stage) => setBusy({ p, stage, preview }));
      const data = parseReceipt(text);
      if (!data.total && !data.merchant) toast.error('No pude leer la boleta. Prueba con más luz y la boleta estirada.');
      onResult({ ...data, text, preview });
    } catch (e) {
      console.error(e);
      toast.error('No se pudo cargar el lector de boletas. Revisa tu conexión la primera vez que lo uses.');
      URL.revokeObjectURL(preview);
    } finally {
      setBusy(null);
      if (input.current) input.current.value = '';
      if (camera.current) camera.current.value = '';
    }
  };

  return (
    <>
      <input ref={input} type="file" accept="image/*" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} aria-label="Elegir foto de boleta" tabIndex={-1} />
      <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} aria-hidden tabIndex={-1} />
      {busy ? (
        <div className="flex items-center gap-3 rounded-2xl border border-border bg-surface-2 p-3">
          <img src={busy.preview} alt="" className="h-14 w-11 rounded-lg object-cover" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">{busy.stage}…</p>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-border">
              <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${Math.max(5, busy.p * 100)}%` }} />
            </div>
            <p className="mt-1 text-[11px] text-muted">Se lee en tu teléfono: la foto no se envía a ningún lado.</p>
          </div>
        </div>
      ) : (
        <div className="flex items-stretch gap-2 rounded-2xl border border-dashed border-primary/60 bg-primary-soft/60 p-2">
          <button type="button" onClick={() => camera.current?.click()} className="flex flex-1 items-center gap-3 rounded-xl p-1.5 text-left transition-colors hover:bg-primary-soft">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary text-primary-fg">
              <Camera size={20} />
            </span>
            <span>
              <span className="block text-sm font-semibold">Escanear boleta</span>
              <span className="block text-xs text-muted">Completo el monto, la fecha y el comercio</span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => input.current?.click()}
            className="flex shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl px-3 text-[11px] font-medium text-muted transition-colors hover:bg-primary-soft hover:text-text"
            aria-label="Elegir foto de la galería"
          >
            <Images size={18} />
            Galería
          </button>
        </div>
      )}
    </>
  );
}

/** Resumen de lo leído, con aviso si el total es dudoso y el texto completo plegable. */
export function ScanSummary({ r, categoryName, learned }: { r: ScanOutcome; categoryName?: string; learned?: boolean }) {
  const [open, setOpen] = useState(false);
  const doubtful = !r.total || r.confidence < 0.6;
  return (
    <div className={cn('rounded-2xl border p-3 text-sm', doubtful ? 'border-warning/50 bg-warning-soft' : 'border-primary/40 bg-primary-soft/60')}>
      <div className="flex gap-3">
        <img src={r.preview} alt="Boleta escaneada" className="h-16 w-12 shrink-0 rounded-lg object-cover" />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 font-medium">
            {doubtful ? <CircleAlert size={15} className="text-warning" /> : <CheckCircle2 size={15} className="text-primary" />}
            {doubtful ? 'Revisa el monto: no estoy seguro' : 'Boleta leída: revisa y guarda'}
          </p>
          <p className="mt-0.5 text-xs text-muted">
            {[r.merchant, r.total ? formatCLP(r.total) : 'sin total', r.date && r.date.split('-').reverse().join('/'), r.rut && `RUT ${r.rut}`].filter(Boolean).join(' · ')}
          </p>
          {categoryName && (
            <p className="mt-0.5 text-xs text-muted">
              Categoría: <b>{categoryName}</b> {learned ? '(aprendida de tus movimientos)' : '(sugerida)'}
            </p>
          )}
        </div>
      </div>
      <button type="button" onClick={() => setOpen(!open)} className="mt-2 flex items-center gap-1 text-xs text-muted">
        <ChevronDown size={14} className={cn('transition-transform', open && 'rotate-180')} /> Ver texto leído
      </button>
      {open && <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap rounded-lg bg-surface p-2 font-mono text-[11px] leading-snug">{r.text.trim()}</pre>}
    </div>
  );
}
