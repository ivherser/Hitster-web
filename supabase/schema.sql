-- Mina Harker: tabla de salas multijugador.
-- Ejecutar entero en Supabase → SQL Editor → New query → Run.

create table if not exists public.rooms (
  code text primary key,
  state jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Seguridad por filas: la clave publicable (anon) puede leer, crear y
-- actualizar salas. No se permite borrar desde el cliente.
alter table public.rooms enable row level security;

drop policy if exists "rooms_select_anon" on public.rooms;
create policy "rooms_select_anon" on public.rooms
  for select to anon using (true);

drop policy if exists "rooms_insert_anon" on public.rooms;
create policy "rooms_insert_anon" on public.rooms
  for insert to anon with check (true);

drop policy if exists "rooms_update_anon" on public.rooms;
create policy "rooms_update_anon" on public.rooms
  for update to anon using (true) with check (true);

-- Realtime: publicar los cambios de la tabla para que cada móvil
-- reciba el estado nuevo al instante.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'rooms'
  ) then
    alter publication supabase_realtime add table public.rooms;
  end if;
end $$;

-- Limpieza opcional de salas viejas (ejecutar a mano cuando se quiera):
-- delete from public.rooms where updated_at < now() - interval '7 days';
