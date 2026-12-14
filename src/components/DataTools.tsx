import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { FileSpreadsheet, DownloadCloud, UploadCloud, Loader2 } from 'lucide-react';
import { db } from '@/db/db';
import { Button, Label, Segmented, Sheet } from './ui';
import { createBackup, backupFileName, parseBackup, backupSummary, restoreBackup, type Backup } from '@/lib/backup';
import { buildWorkbook, workbookBlob, excelFileName } from '@/lib/excel';
import { saveFile } from '@/lib/files';
import { currentMonth, monthLabel, monthRange } from '@/lib/dates';
import { transactionsBetween } from '@/db/repo';

type Range = 'month' | 'year' | 'all';

/** Exporta a Excel el mes indicado, el año en curso o todo el historial. */
export async function exportExcel(range: Range, month = currentMonth()) {
  const year = month.slice(0, 4);
  const all = await db.transactions.toArray();
  let from: string;
  let to: string;
  let title: string;
  if (range === 'month') {
    [from, to] = monthRange(month);
    title = monthLabel(month);
  } else if (range === 'year') {
    from = `${year}-01-01`;
    to = `${year}-12-31`;
    title = `Año ${year}`;
  } else {
    const dates = all.map((t) => t.date).sort();
    from = dates[0] ?? `${year}-01-01`;
    to = dates[dates.length - 1] ?? `${year}-12-31`;
    title = 'Historial completo';
  }
  const txs = range === 'all' ? all : await transactionsBetween(from, to);
  const [categories, plans, bills] = await Promise.all([db.categories.toArray(), db.plans.toArray(), db.bills.toArray()]);
  const wb = await buildWorkbook({ txs, allTxs: all, categories, plans, bills, from, to, title });
  await saveFile(excelFileName(title), await workbookBlob(wb));
  return txs.length;
}

export function DataTools() {
  const [excelOpen, setExcelOpen] = useState(false);
  const [range, setRange] = useState<Range>('month');
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Backup | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      console.error(e);
      toast.error((e as Error).message || 'Algo salió mal');
    } finally {
      setBusy(false);
    }
  };

  const summary = pending ? backupSummary(pending) : null;

  return (
    <>
      <div className="grid gap-2">
        <Button variant="outline" onClick={() => setExcelOpen(true)}>
          <FileSpreadsheet size={16} /> Exportar a Excel
        </Button>
        <div className="grid grid-cols-2 gap-2">
          <Button
            variant="outline"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const b = await createBackup(db);
                await saveFile(backupFileName(), new Blob([JSON.stringify(b)], { type: 'application/json' }));
                toast.success(`Respaldo listo: ${b.tables.transactions.length} movimientos`);
              })
            }
          >
            <DownloadCloud size={16} /> Respaldar
          </Button>
          <Button variant="outline" disabled={busy} onClick={() => fileRef.current?.click()}>
            <UploadCloud size={16} /> Restaurar
          </Button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          aria-label="Elegir archivo de respaldo"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            try {
              setPending(parseBackup(await f.text()));
            } catch (err) {
              toast.error((err as Error).message);
            }
          }}
        />
      </div>

      <Sheet open={excelOpen} onOpenChange={setExcelOpen} title="Exportar a Excel" description="Incluye movimientos, resumen por mes, categorías, cuotas y cuentas.">
        <div className="space-y-4">
          <div>
            <Label>Período</Label>
            <Segmented
              value={range}
              onChange={setRange}
              options={[
                { value: 'month', label: 'Este mes' },
                { value: 'year', label: 'Este año' },
                { value: 'all', label: 'Todo' },
              ]}
            />
          </div>
          <Button
            size="lg"
            className="w-full"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const n = await exportExcel(range);
                toast.success(`Excel listo con ${n} movimientos`);
                setExcelOpen(false);
              })
            }
          >
            {busy ? <Loader2 size={18} className="animate-spin" /> : <FileSpreadsheet size={18} />} Generar Excel
          </Button>
        </div>
      </Sheet>

      <Sheet open={!!pending} onOpenChange={(o) => !o && setPending(null)} title="Restaurar respaldo" description={summary ? `Respaldo del ${summary.fecha.split('-').reverse().join('-')}` : undefined}>
        {summary && pending && (
          <div className="space-y-4">
            <ul className="grid grid-cols-2 gap-2 text-sm">
              {[
                ['Movimientos', summary.movimientos],
                ['Categorías', summary.categorias],
                ['Cuentas', summary.cuentas],
                ['Compras en cuotas', summary.cuotas],
              ].map(([k, v]) => (
                <li key={k} className="rounded-xl bg-surface-2 px-3 py-2">
                  <span className="block text-xs text-muted">{k}</span>
                  <span className="tabular font-semibold">{v}</span>
                </li>
              ))}
            </ul>
            <div className="grid gap-2">
              <Button
                size="lg"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    const r = await restoreBackup(db, pending, 'merge');
                    toast.success(`Combinado: ${r.added} nuevos, ${r.updated} actualizados`);
                    setPending(null);
                  })
                }
              >
                Combinar con mis datos
              </Button>
              <p className="-mt-1 text-xs text-muted">Agrega lo que falta y conserva tus cambios más recientes.</p>
              <Button
                size="lg"
                variant="danger"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    const r = await restoreBackup(db, pending, 'replace');
                    toast.success(`Restaurado: ${r.added + r.updated} registros${r.removed ? `, ${r.removed} eliminados` : ''}`);
                    setPending(null);
                  })
                }
              >
                Reemplazar todo por el respaldo
              </Button>
              <p className="-mt-1 text-xs text-muted">Tus datos quedarán exactamente como en el respaldo (también en la nube si tienes sesión).</p>
            </div>
          </div>
        )}
      </Sheet>
    </>
  );
}
