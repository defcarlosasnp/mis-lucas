import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Cloud, CloudOff, RefreshCw, LogOut, CircleAlert, Check } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { es } from 'date-fns/locale';
import { Button, Card, CardTitle, Input, Label, Segmented, Sheet } from './ui';
import { useSync, signIn, signUp, signOut, resetPassword, updatePassword, syncNow, clearNotice } from '@/sync/store';
import { cn } from '@/lib/utils';

export function syncLabel(s: ReturnType<typeof useSync>) {
  if (!s.user) return 'Sin sesión';
  if (s.state === 'syncing') return 'Sincronizando…';
  if (s.state === 'offline') return 'Sin conexión: se sincroniza al volver';
  if (s.state === 'error') return 'Error al sincronizar';
  if (s.lastSync) return `Sincronizado ${formatDistanceToNow(s.lastSync, { addSuffix: true, locale: es })}`;
  return 'Conectado';
}

/** Indicador compacto (menú lateral de escritorio). */
export function SyncBadge() {
  const s = useSync();
  if (!s.configured) return null;
  const Icon = s.user ? Cloud : CloudOff;
  return (
    <button onClick={() => syncNow()} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs text-muted hover:bg-surface-2" title="Sincronizar ahora">
      <Icon size={15} className={cn('shrink-0', s.state === 'error' ? 'text-danger' : s.user ? 'text-primary' : '')} />
      <span className="min-w-0 flex-1 truncate">{s.user ? syncLabel(s) : 'Datos solo en este equipo'}</span>
      {s.state === 'syncing' && <RefreshCw size={13} className="animate-spin" />}
    </button>
  );
}

/** Avisos globales: confirmación de correo y cambio de contraseña. */
export function SyncNotices() {
  const s = useSync();
  const [pw, setPw] = useState('');
  useEffect(() => {
    if (s.notice) {
      toast.success(s.notice);
      clearNotice();
    }
  }, [s.notice]);
  return (
    <Sheet open={s.recovery} onOpenChange={() => {}} title="Nueva contraseña" description="Escribe la contraseña que quieres usar desde ahora.">
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await updatePassword(pw);
            toast.success('Contraseña actualizada');
          } catch (err) {
            toast.error((err as Error).message);
          }
        }}
      >
        <Input type="password" autoComplete="new-password" minLength={6} placeholder="Mínimo 6 caracteres" value={pw} onChange={(e) => setPw(e.target.value)} />
        <Button type="submit" size="lg" className="w-full" disabled={pw.length < 6}>
          Guardar contraseña
        </Button>
      </form>
    </Sheet>
  );
}

export function SyncCard() {
  const s = useSync();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [askWipe, setAskWipe] = useState(false);

  if (!s.configured) {
    return (
      <Card>
        <CardTitle className="mb-2 flex items-center gap-1.5">
          <CloudOff size={15} /> Sincronización
        </CardTitle>
        <p className="text-sm text-muted">
          Esta versión funciona solo en este equipo. Para sincronizar entre la web y el celular hay que conectar un proyecto de Supabase (ver README).
        </p>
      </Card>
    );
  }

  if (s.user) {
    return (
      <Card>
        <CardTitle className="mb-3 flex items-center gap-1.5">
          <Cloud size={15} /> Cuenta y sincronización
        </CardTitle>
        <div className="flex items-center gap-3 rounded-xl bg-surface-2 p-3">
          <div className={cn('grid h-9 w-9 shrink-0 place-items-center rounded-full', s.state === 'error' ? 'bg-danger-soft text-danger' : 'bg-primary-soft text-primary')}>
            {s.state === 'error' ? <CircleAlert size={18} /> : <Check size={18} />}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{s.user.email}</p>
            <p className={cn('text-xs', s.state === 'error' ? 'text-danger' : 'text-muted')}>{syncLabel(s)}</p>
          </div>
          <Button variant="ghost" size="icon" aria-label="Sincronizar ahora" onClick={() => syncNow()}>
            <RefreshCw size={17} className={cn(s.state === 'syncing' && 'animate-spin')} />
          </Button>
        </div>
        {s.state === 'error' && s.error && <p className="mt-2 text-xs text-danger">{s.error}</p>}
        <p className="mt-3 text-xs text-muted">
          Tus movimientos, cuentas, cuotas, categorías y presupuestos se guardan en tu cuenta y aparecen en todos tus dispositivos. La app sigue funcionando sin conexión.
        </p>
        {askWipe ? (
          <div className="mt-3 rounded-xl border border-border p-3 text-sm">
            <p className="mb-2 font-medium">¿Qué hacemos con los datos de este equipo?</p>
            <div className="grid gap-2">
              <Button variant="secondary" size="sm" onClick={() => signOut(true).then(() => toast('Sesión cerrada. Tus datos siguen en la nube.'))}>
                Borrarlos de este equipo (recomendado)
              </Button>
              <Button variant="ghost" size="sm" onClick={() => signOut(false).then(() => toast('Sesión cerrada'))}>
                Dejarlos aquí
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setAskWipe(false)}>
                Cancelar
              </Button>
            </div>
          </div>
        ) : (
          <Button variant="outline" size="sm" className="mt-3 w-full" onClick={() => setAskWipe(true)}>
            <LogOut size={15} /> Cerrar sesión
          </Button>
        )}
      </Card>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === 'login') {
        await signIn(email.trim(), password);
        toast.success('Sesión iniciada: sincronizando tus datos');
      } else {
        const needsConfirm = await signUp(email.trim(), password);
        toast.success(needsConfirm ? 'Te enviamos un correo para confirmar tu cuenta' : 'Cuenta creada');
        if (needsConfirm) setMode('login');
      }
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardTitle className="mb-1 flex items-center gap-1.5">
        <Cloud size={15} /> Sincroniza tus dispositivos
      </CardTitle>
      <p className="mb-3 text-sm text-muted">Crea una cuenta para tener tus datos en la web y en el celular, y no perderlos si cambias de equipo.</p>
      <Segmented
        value={mode}
        onChange={setMode}
        options={[
          { value: 'login', label: 'Iniciar sesión' },
          { value: 'signup', label: 'Crear cuenta' },
        ]}
      />
      <form onSubmit={submit} className="mt-3 space-y-3">
        <div>
          <Label htmlFor="s-email">Correo</Label>
          <Input id="s-email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="s-pass">Contraseña</Label>
          <Input
            id="s-pass"
            type="password"
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <Button type="submit" className="w-full" disabled={busy || !email || password.length < 6}>
          {busy ? 'Un momento…' : mode === 'login' ? 'Entrar' : 'Crear cuenta'}
        </Button>
        {mode === 'login' && (
          <button
            type="button"
            className="w-full text-center text-xs text-muted underline-offset-2 hover:underline"
            onClick={async () => {
              if (!email) return toast('Escribe tu correo primero');
              try {
                await resetPassword(email.trim());
                toast.success('Te enviamos un correo para crear una nueva contraseña');
              } catch (err) {
                toast.error((err as Error).message);
              }
            }}
          >
            ¿Olvidaste tu contraseña?
          </button>
        )}
        {mode === 'signup' && <p className="text-xs text-muted">Los datos que ya tienes en este equipo se subirán a tu cuenta.</p>}
      </form>
    </Card>
  );
}
