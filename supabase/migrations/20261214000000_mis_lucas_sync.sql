-- Mis Lucas: sincronización entre dispositivos.
--
-- Cada registro local (movimiento, categoría, presupuesto, cuota, cuenta) se guarda como
-- una fila de `records` con sus datos en JSON. La app es "primero local": funciona sin
-- conexión y sincroniza cuando hay sesión. Si el mismo registro cambió en dos equipos,
-- gana el cambio más reciente (`updated_at`, reloj del dispositivo en milisegundos).
--
-- Cómo aplicarlo: Supabase → SQL Editor → pegar este archivo → Run.

create table if not exists public.records (
  user_id    uuid    not null default auth.uid() references auth.users (id) on delete cascade,
  tbl        text    not null check (tbl in ('transactions', 'categories', 'budgets', 'plans', 'bills')),
  id         text    not null,
  data       jsonb,
  updated_at bigint  not null,
  deleted    boolean not null default false,
  -- Momento en que llegó al servidor: sirve para descargar solo lo nuevo
  server_at  timestamptz not null default clock_timestamp(),
  primary key (user_id, tbl, id)
);

create index if not exists records_user_server_at on public.records (user_id, server_at);

-- Acceso por la API solo para usuarios con sesión (no para anónimos)
revoke all on table public.records from anon;
grant select, insert, update, delete on table public.records to authenticated;

-- Seguridad: cada usuario solo puede ver y escribir sus propias filas
alter table public.records enable row level security;

drop policy if exists "records: leer propios" on public.records;
create policy "records: leer propios" on public.records
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "records: insertar propios" on public.records;
create policy "records: insertar propios" on public.records
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "records: actualizar propios" on public.records;
create policy "records: actualizar propios" on public.records
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "records: borrar propios" on public.records;
create policy "records: borrar propios" on public.records
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Sube un lote de cambios. Solo reemplaza una fila si el cambio que llega es igual o más
-- reciente que el guardado (así un equipo desactualizado no pisa datos nuevos).
create or replace function public.push_records(rows jsonb)
returns integer
language sql
security invoker
set search_path = ''
as $$
  with input as (
    select
      r ->> 'tbl'                              as tbl,
      r ->> 'id'                               as id,
      r -> 'data'                              as data,
      (r ->> 'updated_at')::bigint             as updated_at,
      coalesce((r ->> 'deleted')::boolean, false) as deleted
    from jsonb_array_elements(rows) as r
  ),
  upserted as (
    insert into public.records as rec (user_id, tbl, id, data, updated_at, deleted, server_at)
    select auth.uid(), tbl, id, case when deleted then null else data end, updated_at, deleted, clock_timestamp()
    from input
    on conflict (user_id, tbl, id) do update
      set data = excluded.data,
          updated_at = excluded.updated_at,
          deleted = excluded.deleted,
          server_at = clock_timestamp()
      where rec.updated_at <= excluded.updated_at
    returning 1
  )
  select count(*)::integer from upserted;
$$;

revoke all on function public.push_records(jsonb) from public, anon;
grant execute on function public.push_records(jsonb) to authenticated;
