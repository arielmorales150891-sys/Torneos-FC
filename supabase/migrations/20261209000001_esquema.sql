-- Tablas públicas: lectura para todos, sin escritura directa.
-- La escritura pasa solo por las funciones RPC de 20261209000003_funciones.sql.

create extension if not exists pgcrypto with schema extensions;

create table public.tournaments (
  id         text primary key check (id ~ '^[a-z0-9]{1,32}$'),  -- mismo formato que uid() del prototipo
  name       text not null default '',
  data       jsonb not null check (
               jsonb_typeof(data) = 'object'
               and jsonb_typeof(data->'parts') = 'array'
               and jsonb_typeof(data->'matches') = 'array'),
  updated_at timestamptz not null default now()
);

comment on table public.tournaments is 'Torneos completos (formato del prototipo) en data. Lectura pública; escritura solo por RPC.';
comment on column public.tournaments.updated_at is 'Token de versión para save_tournament (p_base).';

create table public.draws (
  id         text primary key default 'actual' check (id ~ '^[a-z0-9]{1,32}$'),
  data       jsonb not null default '{}' check (jsonb_typeof(data) = 'object'),
  updated_at timestamptz not null default now()
);

comment on table public.draws is 'Sorteo en vivo. Lectura pública; escritura solo por RPC.';

alter table public.tournaments enable row level security;
alter table public.draws       enable row level security;

create policy "lectura pública" on public.tournaments
  for select to anon, authenticated using (true);
create policy "lectura pública" on public.draws
  for select to anon, authenticated using (true);

-- Supabase da todos los privilegios a anon y authenticated por defecto: se dejan solo en lectura.
revoke all on public.tournaments, public.draws from anon, authenticated;
grant select on public.tournaments, public.draws to anon, authenticated;
