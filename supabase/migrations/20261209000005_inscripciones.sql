-- Inscripciones abiertas: un formulario público para que cada participante se inscriba en un torneo.
--
-- Excepción deliberada a «escritura solo con código»: register() no pide código de acceso.
-- En su lugar exige el token secreto del enlace del formulario (que solo conoce quien lo recibe),
-- que las inscripciones de ese torneo estén abiertas y un límite de intentos por IP.

-- ---------- tablas ----------

create table public.registrations (
  id            bigint generated always as identity primary key,
  tournament_id text not null references public.tournaments (id) on delete cascade,
  name          text not null check (length(name) between 1 and 40),
  teams         text[] not null default '{}' check (cardinality(teams) <= 3),  -- solo preferencia: el sorteo no la usa
  created_at    timestamptz not null default now()
);

create unique index registrations_nombre_unico on public.registrations (tournament_id, lower(name));
create index registrations_torneo on public.registrations (tournament_id, created_at);

comment on table public.registrations is 'Inscritos por torneo. Lectura pública; alta solo por register(), baja por delete_registration().';

alter table public.registrations enable row level security;
create policy "lectura pública" on public.registrations
  for select to anon, authenticated using (true);
revoke all on public.registrations from anon, authenticated;
grant select on public.registrations to anon, authenticated;

-- Estado del formulario de cada torneo. Privado: el token es lo que da acceso al formulario.
create table private.signups (
  tournament_id text primary key references public.tournaments (id) on delete cascade,
  token         text not null unique,
  open          boolean not null default true,
  updated_at    timestamptz not null default now()
);

-- Intentos de inscripción por IP, para el límite.
create table private.signup_hits (
  id     bigint generated always as identity primary key,
  client text not null,
  at     timestamptz not null default now()
);
create index signup_hits_client_at on private.signup_hits (client, at);
create index signup_hits_at        on private.signup_hits (at);

alter table private.signups     enable row level security;
alter table private.signup_hits enable row level security;
revoke all on private.signups, private.signup_hits from public, anon, authenticated;

-- ---------- utilidades privadas ----------

-- IP del cliente según las cabeceras que entrega la API (cf-connecting-ip no se puede falsificar).
create function private.client_ip()
returns text
language sql
stable
set search_path = ''
as $$
  select coalesce(
    nullif(trim((nullif(current_setting('request.headers', true), '')::json)->>'cf-connecting-ip'), ''),
    nullif(trim(split_part((nullif(current_setting('request.headers', true), '')::json)->>'x-forwarded-for', ',', 1)), ''),
    'desconocido')
$$;

-- Texto aleatorio sin caracteres ambiguos (sin i, l, o, 0, 1).
create function private.random_token(p_len int)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_alpha constant text := 'abcdefghjkmnpqrstuvwxyz23456789';
  v_out   text := '';
  v_byte  int;
begin
  while length(v_out) < p_len loop
    v_byte := get_byte(extensions.gen_random_bytes(1), 0);
    if v_byte < 248 then
      v_out := v_out || substr(v_alpha, v_byte % 31 + 1, 1);
    end if;
  end loop;
  return v_out;
end
$$;

revoke all on function private.client_ip(), private.random_token(int) from public, anon, authenticated;

-- ---------- funciones del organizador (con código) ----------

-- Estado del formulario: {ok, open, token}. token es null si nunca se abrió.
create function public.signup_status(p_code text, p_tournament text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_auth jsonb := private.check_code(p_code);
  v_row  private.signups;
begin
  if not (v_auth->>'ok')::boolean then
    return v_auth;
  end if;
  select * into v_row from private.signups where tournament_id = p_tournament;
  return jsonb_build_object('ok', true, 'open', coalesce(v_row.open, false), 'token', v_row.token);
end
$$;

-- Abre o cierra las inscripciones. Al abrir por primera vez se crea el enlace; reabrir conserva el mismo.
create function public.set_signup(p_code text, p_tournament text, p_open boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_auth jsonb := private.check_code(p_code);
  v_row  private.signups;
begin
  if not (v_auth->>'ok')::boolean then
    return v_auth;
  end if;
  if not exists (select 1 from public.tournaments where id = p_tournament) then
    return jsonb_build_object('ok', false, 'error', 'no_existe');
  end if;

  insert into private.signups (tournament_id, token, open)
  values (p_tournament, private.random_token(16), coalesce(p_open, false))
  on conflict (tournament_id) do update set open = excluded.open, updated_at = now()
  returning * into v_row;

  return jsonb_build_object('ok', true, 'open', v_row.open, 'token', v_row.token);
end
$$;

create function public.delete_registration(p_code text, p_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_auth jsonb := private.check_code(p_code);
begin
  if not (v_auth->>'ok')::boolean then
    return v_auth;
  end if;
  delete from public.registrations where id = p_id;
  return jsonb_build_object('ok', true);
end
$$;

-- ---------- funciones públicas del formulario (con el token del enlace) ----------

-- Datos para mostrar el formulario: {ok, name, open, count}.
create function public.signup_info(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_row  private.signups;
  v_name text;
begin
  select * into v_row from private.signups where token = lower(trim(coalesce(p_token, '')));
  if not found then
    return jsonb_build_object('ok', false, 'error', 'no_existe');
  end if;
  select name into v_name from public.tournaments where id = v_row.tournament_id;
  return jsonb_build_object('ok', true, 'name', v_name, 'open', v_row.open,
    'count', (select count(*) from public.registrations where tournament_id = v_row.tournament_id));
end
$$;

-- Inscribe a una persona. Errores: no_existe, cerrado, nombre_invalido, nombre_repetido, lleno, demasiados_intentos.
-- Nunca lanza excepción por datos del usuario: así el intento queda registrado para el límite.
create function public.register(p_token text, p_name text, p_teams text[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_client text := private.client_ip();
  v_row    private.signups;
  v_name   text := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_teams  text[];
  v_id     bigint;
begin
  delete from private.signup_hits where at < now() - interval '1 day';
  -- 60 por hora y por IP: en una misma casa o local todos comparten la IP
  if (select count(*) from private.signup_hits where client = v_client and at > now() - interval '1 hour') >= 60 then
    return jsonb_build_object('ok', false, 'error', 'demasiados_intentos');
  end if;
  insert into private.signup_hits (client) values (v_client);

  select * into v_row from private.signups where token = lower(trim(coalesce(p_token, '')));
  if not found then
    return jsonb_build_object('ok', false, 'error', 'no_existe');
  end if;
  if not v_row.open then
    return jsonb_build_object('ok', false, 'error', 'cerrado');
  end if;
  if length(v_name) not between 1 and 40 then
    return jsonb_build_object('ok', false, 'error', 'nombre_invalido');
  end if;

  -- equipos: sin vacíos ni repetidos, máximo 3 y 40 caracteres cada uno, en el orden elegido
  select coalesce(array_agg(t order by first_pos), '{}') into v_teams
    from (select left(regexp_replace(trim(x), '\s+', ' ', 'g'), 40) as t, min(ord) as first_pos
            from unnest(coalesce(p_teams, '{}')) with ordinality as u(x, ord)
           where trim(coalesce(x, '')) <> ''
           group by 1
           order by 2
           limit 3) s;

  if (select count(*) from public.registrations where tournament_id = v_row.tournament_id) >= 200 then
    return jsonb_build_object('ok', false, 'error', 'lleno');
  end if;

  insert into public.registrations (tournament_id, name, teams)
  values (v_row.tournament_id, v_name, v_teams)
  on conflict (tournament_id, lower(name)) do nothing
  returning id into v_id;

  if v_id is null then
    return jsonb_build_object('ok', false, 'error', 'nombre_repetido');
  end if;
  return jsonb_build_object('ok', true, 'id', v_id);
end
$$;

revoke all on function
  public.signup_status(text, text),
  public.set_signup(text, text, boolean),
  public.delete_registration(text, bigint),
  public.signup_info(text),
  public.register(text, text, text[])
from public, anon, authenticated;

grant execute on function
  public.signup_status(text, text),
  public.set_signup(text, text, boolean),
  public.delete_registration(text, bigint),
  public.signup_info(text),
  public.register(text, text, text[])
to anon, authenticated;

-- Vista en vivo de los inscritos para el organizador.
alter publication supabase_realtime add table public.registrations;
