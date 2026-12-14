// Sesión y estado de la sincronización, compartidos por toda la app.
import { useSyncExternalStore } from 'react';
import { db } from '@/db/db';
import { wipeAll } from '@/db/repo';
import { onLocalChange, resetSyncMarks, setSyncUser, syncOnce } from './engine';
import { redirectUrl, supabase, supabaseTransport, syncConfigured } from './supabase';

export interface SyncStatus {
  configured: boolean;
  user: { id: string; email: string } | null;
  state: 'off' | 'idle' | 'syncing' | 'error' | 'offline';
  lastSync?: number;
  error?: string;
  /** El usuario llegó desde el correo de "olvidé mi contraseña". */
  recovery: boolean;
  /** Aviso para mostrar una vez (por ejemplo, tras confirmar el correo). */
  notice?: string;
}

let status: SyncStatus = { configured: syncConfigured, user: null, state: 'off', recovery: false };
const subs = new Set<() => void>();
function set(patch: Partial<SyncStatus>) {
  status = { ...status, ...patch };
  subs.forEach((fn) => fn());
}

export function useSync() {
  return useSyncExternalStore(
    (fn) => {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    () => status,
  );
}

let timer: ReturnType<typeof setTimeout> | undefined;
let running = false;
let again = false;

function schedule(ms: number) {
  if (!status.user) return;
  clearTimeout(timer);
  timer = setTimeout(run, ms);
}

async function run() {
  if (!supabase || !status.user) return;
  if (running) {
    again = true;
    return;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    set({ state: 'offline' });
    return;
  }
  running = true;
  set({ state: 'syncing', error: undefined });
  try {
    await syncOnce(db, supabaseTransport(supabase), status.user.id);
    set({ state: 'idle', lastSync: Date.now() });
  } catch (e) {
    set({ state: 'error', error: e instanceof Error ? e.message : String(e) });
  } finally {
    running = false;
    if (again) {
      again = false;
      schedule(500);
    }
  }
}

export function syncNow() {
  schedule(0);
}

let started = false;
/** Se llama una vez al iniciar la app. Sin Supabase configurado no hace nada. */
export async function startSync() {
  if (!supabase || started) return;
  started = true;
  const params = new URLSearchParams(window.location.search);
  const errorDesc = params.get('error_description');

  const apply = (session: { user: { id: string; email?: string } } | null) => {
    const u = session?.user ? { id: session.user.id, email: session.user.email ?? '' } : null;
    const changed = u?.id !== status.user?.id;
    setSyncUser(u?.id ?? null);
    set({ user: u, state: u ? status.state === 'off' ? 'idle' : status.state : 'off' });
    if (u && changed) schedule(0);
  };

  supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') set({ recovery: true });
    apply(session);
  });
  const { data } = await supabase.auth.getSession();
  apply(data.session);

  // Limpia ?code=… o ?error=… que dejan los correos de confirmación
  if (params.has('code') || params.has('error')) {
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.hash || '#/'}`);
    if (errorDesc) set({ notice: 'Tu correo quedó confirmado. Inicia sesión con tu contraseña.' });
    else if (data.session) set({ notice: 'Correo confirmado. ¡Listo para sincronizar!' });
  }

  onLocalChange(() => schedule(2500));
  setInterval(() => schedule(0), 60_000);
  window.addEventListener('online', () => schedule(0));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') schedule(0);
  });
}

// ── Acciones de cuenta ──
const tr = (msg: string) => {
  const m = msg.toLowerCase();
  if (m.includes('invalid login')) return 'Correo o contraseña incorrectos.';
  if (m.includes('email not confirmed')) return 'Falta confirmar tu correo: revisa tu bandeja de entrada.';
  if (m.includes('already registered')) return 'Ese correo ya tiene una cuenta. Inicia sesión.';
  if (m.includes('password should be')) return 'La contraseña debe tener al menos 6 caracteres.';
  if (m.includes('rate limit')) return 'Demasiados intentos. Espera un momento.';
  if (m.includes('fetch')) return 'No hay conexión con el servidor.';
  return msg;
};

export async function signIn(email: string, password: string) {
  if (!supabase) throw new Error('Sincronización no configurada');
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw new Error(tr(error.message));
}

/** Crea la cuenta. Devuelve true si hay que confirmar el correo antes de entrar. */
export async function signUp(email: string, password: string) {
  if (!supabase) throw new Error('Sincronización no configurada');
  const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: redirectUrl() } });
  if (error) throw new Error(tr(error.message));
  return !data.session;
}

export async function resetPassword(email: string) {
  if (!supabase) return;
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: redirectUrl() });
  if (error) throw new Error(tr(error.message));
}

export async function updatePassword(password: string) {
  if (!supabase) return;
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw new Error(tr(error.message));
  set({ recovery: false });
}

/** Cierra sesión; opcionalmente borra los datos de este equipo (quedan en la nube). */
export async function signOut(wipeLocal: boolean) {
  if (!supabase) return;
  const id = status.user?.id;
  await run(); // intenta subir lo pendiente antes de salir
  await supabase.auth.signOut();
  setSyncUser(null);
  if (wipeLocal) {
    await wipeAll();
    if (id) resetSyncMarks(id);
  }
  set({ user: null, state: 'off', lastSync: undefined });
}

export function clearNotice() {
  set({ notice: undefined });
}
