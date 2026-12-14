import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Sun, Moon, Monitor, Plus, Archive, ArchiveRestore, Sparkles, Trash2, Info, Check, BellRing, Smartphone } from 'lucide-react';
import { isNative, notificationsEnabled, requestNotifications } from '@/lib/notify';
import { useApp } from '@/App';
import { useCategories } from '@/hooks/data';
import { saveCategory, setCategoryArchived, loadDemoData, wipeAll } from '@/db/repo';
import type { Category, TxType } from '@/db/db';
import { Button, Card, CardTitle, Input, Label, Segmented, Sheet } from '@/components/ui';
import { CategoryIcon, ICONS, COLORS } from '@/components/CategoryIcon';
import { cn } from '@/lib/utils';
import { SyncCard } from '@/components/SyncCard';
import { DataTools } from '@/components/DataTools';

export default function Ajustes() {
  const { theme, setTheme } = useApp();
  const { list } = useCategories();
  const [tab, setTab] = useState<TxType>('expense');
  const [editing, setEditing] = useState<Partial<Category> | null>(null);
  const [confirmWipe, setConfirmWipe] = useState(false);

  const cats = list.filter((c) => c.type === tab);
  const active = cats.filter((c) => !c.archived);
  const archived = cats.filter((c) => c.archived);

  return (
    <div className="space-y-4 animate-[fade_.3s] lg:mx-auto lg:max-w-3xl">
      <h1 className="text-xl font-bold tracking-tight">Ajustes</h1>

      <SyncCard />

      <Card>
        <CardTitle className="mb-3">Apariencia</CardTitle>
        <Segmented
          value={theme}
          onChange={setTheme}
          options={[
            { value: 'system', label: <span className="inline-flex items-center gap-1.5"><Monitor size={15} /> Sistema</span> },
            { value: 'light', label: <span className="inline-flex items-center gap-1.5"><Sun size={15} /> Claro</span> },
            { value: 'dark', label: <span className="inline-flex items-center gap-1.5"><Moon size={15} /> Oscuro</span> },
          ]}
        />
      </Card>

      <Reminders />

      <Card className="px-2">
        <div className="mb-3 flex items-center justify-between px-2">
          <CardTitle>Categorías</CardTitle>
          <Button size="sm" variant="secondary" onClick={() => setEditing({ type: tab, icon: 'more', color: COLORS[0], name: '' })}>
            <Plus size={15} /> Nueva
          </Button>
        </div>
        <div className="px-2">
          <Segmented
            value={tab}
            onChange={setTab}
            options={[
              { value: 'expense', label: 'Gastos' },
              { value: 'income', label: 'Ingresos' },
            ]}
          />
        </div>
        <ul className="mt-2">
          {active.map((c) => (
            <li key={c.id} className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-surface-2">
              <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => setEditing(c)}>
                <CategoryIcon category={c} size={34} />
                <span className="truncate">{c.name}</span>
              </button>
              <Button variant="ghost" size="icon" aria-label={`Archivar ${c.name}`} onClick={() => setCategoryArchived(c.id, true).then(() => toast(`"${c.name}" archivada`))}>
                <Archive size={17} />
              </Button>
            </li>
          ))}
        </ul>
        {archived.length > 0 && (
          <>
            <p className="mt-3 px-2 text-xs font-medium text-muted">Archivadas (no aparecen al registrar, pero conservan su historial)</p>
            <ul>
              {archived.map((c) => (
                <li key={c.id} className="flex items-center gap-3 px-2 py-2 opacity-60">
                  <CategoryIcon category={c} size={34} />
                  <span className="min-w-0 flex-1 truncate">{c.name}</span>
                  <Button variant="ghost" size="icon" aria-label={`Restaurar ${c.name}`} onClick={() => setCategoryArchived(c.id, false)}>
                    <ArchiveRestore size={17} />
                  </Button>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>

      <Card>
        <CardTitle className="mb-1">Tus datos</CardTitle>
        <p className="mb-3 flex gap-2 text-sm text-muted">
          <Info size={16} className="mt-0.5 shrink-0" />
          Los datos viven en este dispositivo y, si inicias sesión, también en tu cuenta. Descarga un respaldo de vez en cuando o exporta tus movimientos a Excel.
        </p>
        <DataTools />
        <div className="mt-2 grid gap-2">
          <Button
            variant="outline"
            onClick={async () => {
              const n = await loadDemoData();
              toast.success(`Se agregaron ${n} movimientos de ejemplo de los últimos 6 meses`);
            }}
          >
            <Sparkles size={16} /> Cargar datos de ejemplo
          </Button>
          {confirmWipe ? (
            <div className="rounded-xl border border-danger/40 bg-danger-soft p-3 text-sm">
              <p className="font-medium text-danger">¿Borrar todos los movimientos, presupuestos y categorías personalizadas?</p>
              <div className="mt-2 flex gap-2">
                <Button variant="secondary" size="sm" className="flex-1" onClick={() => setConfirmWipe(false)}>
                  Cancelar
                </Button>
                <Button
                  size="sm"
                  className="flex-1 bg-danger text-white"
                  onClick={async () => {
                    await wipeAll();
                    setConfirmWipe(false);
                    toast('Datos borrados');
                  }}
                >
                  Sí, borrar todo
                </Button>
              </div>
            </div>
          ) : (
            <Button variant="danger" onClick={() => setConfirmWipe(true)}>
              <Trash2 size={16} /> Borrar todos los datos
            </Button>
          )}
        </div>
      </Card>

      <p className="pb-4 text-center text-xs text-muted">
        Mis Lucas · versión 1.0 · hecha por{' '}
        <a href="https://defcarlosasnp.github.io/portafolio/" target="_blank" rel="noreferrer" className="font-medium text-primary underline-offset-2 hover:underline">
          Carlos Calderón
        </a>{' '}
        ·{' '}
        <a href="https://github.com/defcarlosasnp/mis-lucas" target="_blank" rel="noreferrer" className="underline-offset-2 hover:underline">
          código
        </a>
      </p>

      <CategorySheet editing={editing} onClose={() => setEditing(null)} />
    </div>
  );
}

function Reminders() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const native = isNative();
  useEffect(() => {
    notificationsEnabled().then(setEnabled);
  }, []);
  return (
    <Card>
      <CardTitle className="mb-2 flex items-center gap-1.5">
        <BellRing size={15} /> Recordatorios de cuentas
      </CardTitle>
      {native ? (
        enabled ? (
          <p className="text-sm text-muted">Activados. Te avisaremos a las 10:00 antes de que venza cada cuenta, según lo que configures en Cuentas.</p>
        ) : (
          <>
            <p className="mb-3 text-sm text-muted">Permite las notificaciones para recibir un aviso antes de que venza cada cuenta, aunque la app esté cerrada.</p>
            <Button
              className="w-full"
              onClick={async () => {
                const ok = await requestNotifications();
                setEnabled(ok);
                if (ok) toast.success('Recordatorios activados');
                else toast.error('Permiso denegado. Puedes activarlo en los ajustes de Android.');
              }}
            >
              <BellRing size={16} /> Activar recordatorios
            </Button>
          </>
        )
      ) : (
        <p className="flex gap-2 text-sm text-muted">
          <Smartphone size={16} className="mt-0.5 shrink-0" />
          En la versión web los vencimientos se muestran en Inicio. Para recibir notificaciones con la app cerrada, instala la app de Android.
        </p>
      )}
    </Card>
  );
}

function CategorySheet({ editing, onClose }: { editing: Partial<Category> | null; onClose: () => void }) {
  const [draft, setDraft] = useState<Partial<Category>>({});
  const [key, setKey] = useState<unknown>(null);
  if (editing !== key) {
    setKey(editing);
    setDraft(editing ?? {});
  }
  const valid = (draft.name ?? '').trim().length > 0;
  const save = async () => {
    if (!valid || !draft.type) return;
    await saveCategory({ id: draft.id, name: draft.name!, type: draft.type, icon: draft.icon ?? 'more', color: draft.color ?? COLORS[0] });
    toast.success(draft.id ? 'Categoría actualizada' : 'Categoría creada');
    onClose();
  };
  return (
    <Sheet open={!!editing} onOpenChange={(o) => !o && onClose()} title={draft.id ? 'Editar categoría' : 'Nueva categoría'}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div className="flex items-center gap-3">
          <CategoryIcon category={{ icon: draft.icon ?? 'more', color: draft.color ?? COLORS[0] }} size={48} />
          <div className="flex-1">
            <Label htmlFor="cat-nombre">Nombre</Label>
            <Input id="cat-nombre" value={draft.name ?? ''} maxLength={30} placeholder="Ej: Gimnasio" onChange={(e) => setDraft({ ...draft, name: e.target.value })} autoFocus />
          </div>
        </div>
        <div>
          <Label>Color</Label>
          <div className="grid grid-cols-9 gap-2">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Color ${c}`}
                onClick={() => setDraft({ ...draft, color: c })}
                className="grid aspect-square place-items-center rounded-full text-white"
                style={{ background: c }}
              >
                {draft.color === c && <Check size={16} strokeWidth={3} />}
              </button>
            ))}
          </div>
        </div>
        <div>
          <Label>Ícono</Label>
          <div className="grid grid-cols-7 gap-2">
            {Object.entries(ICONS).map(([name, Icon]) => (
              <button
                key={name}
                type="button"
                aria-label={`Ícono ${name}`}
                onClick={() => setDraft({ ...draft, icon: name })}
                className={cn('grid aspect-square place-items-center rounded-xl border', draft.icon === name ? 'border-primary bg-primary-soft text-primary' : 'border-border text-muted')}
              >
                <Icon size={18} />
              </button>
            ))}
          </div>
        </div>
        <Button type="submit" size="lg" className="w-full" disabled={!valid}>
          Guardar
        </Button>
      </form>
    </Sheet>
  );
}
