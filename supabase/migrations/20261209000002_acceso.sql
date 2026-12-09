-- Códigos de acceso y límite de intentos fallidos.
-- El esquema private no lo expone la API: anon y authenticated no lo pueden tocar.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table private.access_codes (
  id           bigint generated always as identity primary key,
  label        text not null unique check (length(trim(label)) > 0),  -- a quién pertenece: "Diego"
  code_hash    text not null,                                          -- bcrypt del código normalizado
  created_at   timestamptz not null default now(),
  last_used_at timestamptz
);

create table private.access_failures (
  id     bigint generated always as identity primary key,
  client text not null,                     -- IP del cliente según las cabeceras de la petición
  at     timestamptz not null default now()
);

create index access_failures_client_at on private.access_failures (client, at);
create index access_failures_at        on private.access_failures (at);

alter table private.access_codes    enable row level security;
alter table private.access_failures enable row level security;
revoke all on private.access_codes, private.access_failures from public, anon, authenticated;

-- Quita espacios, guiones y mayúsculas: "ABCD-efgh jkmn" = "abcdefghjkmn".
create function private.normalize_code(p_code text)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(lower(coalesce(p_code, '')), '[^a-z0-9]', '', 'g')
$$;

-- Valida un código y aplica el límite de intentos.
-- Devuelve {ok:true, label} o {ok:false, error:'codigo_invalido'|'demasiados_intentos'}.
-- Nunca lanza excepción por un código inválido: eso desharía el registro del fallo.
create function private.check_code(p_code text)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_headers json := nullif(current_setting('request.headers', true), '')::json;
  v_client  text := coalesce(
                      nullif(trim(v_headers->>'cf-connecting-ip'), ''),
                      nullif(trim(split_part(v_headers->>'x-forwarded-for', ',', 1)), ''),
                      'desconocido');
  v_code    text := private.normalize_code(p_code);
  v_id      bigint;
  v_label   text;
begin
  delete from private.access_failures where at < now() - interval '1 day';

  if (select count(*) from private.access_failures
       where client = v_client and at > now() - interval '15 minutes') >= 5
     or (select count(*) from private.access_failures
       where at > now() - interval '15 minutes') >= 50 then
    return jsonb_build_object('ok', false, 'error', 'demasiados_intentos');
  end if;

  if v_code <> '' then
    select c.id, c.label into v_id, v_label
      from private.access_codes c
     where c.code_hash = extensions.crypt(v_code, c.code_hash)
     limit 1;
  end if;

  if v_id is null then
    insert into private.access_failures (client) values (v_client);
    return jsonb_build_object('ok', false, 'error', 'codigo_invalido');
  end if;

  update private.access_codes set last_used_at = now() where id = v_id;
  delete from private.access_failures where client = v_client;
  return jsonb_build_object('ok', true, 'label', v_label);
end
$$;

-- Crea el código de un amigo y lo devuelve UNA sola vez (formato xxxx-xxxx-xxxx).
-- Uso, solo desde el editor SQL de Supabase:   select private.add_code('Diego');
-- Revocar:                                      delete from private.access_codes where label = 'Diego';
create function private.add_code(p_label text)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_alpha constant text := 'abcdefghjkmnpqrstuvwxyz23456789';  -- sin i, l, o, 0, 1
  v_code  text := '';
  v_byte  int;
begin
  while length(v_code) < 12 loop
    v_byte := get_byte(extensions.gen_random_bytes(1), 0);
    if v_byte < 248 then  -- 248 = 8 * 31: descarta para no sesgar el reparto
      v_code := v_code || substr(v_alpha, v_byte % 31 + 1, 1);
    end if;
  end loop;

  insert into private.access_codes (label, code_hash)
  values (trim(p_label), extensions.crypt(v_code, extensions.gen_salt('bf', 8)));

  return substr(v_code, 1, 4) || '-' || substr(v_code, 5, 4) || '-' || substr(v_code, 9, 4);
end
$$;

revoke all on function private.normalize_code(text), private.check_code(text), private.add_code(text)
  from public, anon, authenticated;
