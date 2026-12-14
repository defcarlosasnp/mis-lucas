import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { RemoteRow, Transport } from './engine';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

/** Cliente de Supabase, o null si la app se compiló sin configurarlo (modo solo local). */
export const supabase: SupabaseClient | null =
  url && key
    ? createClient(url, key, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce', storageKey: 'mis-lucas/auth' },
      })
    : null;

export const syncConfigured = !!supabase;

/** Dirección a la que vuelven los correos de confirmación y de nueva contraseña. */
export function redirectUrl() {
  return `${window.location.origin}${window.location.pathname}`;
}

export function supabaseTransport(client: SupabaseClient): Transport {
  return {
    async push(rows: RemoteRow[]) {
      const { error } = await client.rpc('push_records', { rows });
      if (error) throw error;
    },
    async pull(since: string, limit: number) {
      const { data, error } = await client
        .from('records')
        .select('tbl,id,data,updated_at,deleted,server_at')
        .gt('server_at', since)
        .order('server_at', { ascending: true })
        .limit(limit);
      if (error) throw error;
      return (data ?? []) as RemoteRow[];
    },
  };
}
