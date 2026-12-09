-- Funciones RPC de escritura. Son las únicas que anon puede ejecutar.
-- Todas validan el código con private.check_code y responden {ok:true, ...} o {ok:false, error}.
-- Errores: codigo_invalido, demasiados_intentos, datos_invalidos, demasiado_grande, conflicto, borrado.

-- Para la pantalla «Entrar como organizador».
create function public.verify_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  return private.check_code(p_code);
end
$$;

-- Crea o actualiza un torneo.
-- p_base: el updated_at que el cliente leyó (null si el torneo es nuevo).
-- Si otro organizador guardó antes, responde 'conflicto' con la versión vigente y no escribe.
create function public.save_tournament(p_code text, p_id text, p_data jsonb, p_base timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_auth jsonb := private.check_code(p_code);
  v_cur  public.tournaments;
  v_new  timestamptz;
begin
  if not (v_auth->>'ok')::boolean then
    return v_auth;
  end if;

  if p_id is null or p_id !~ '^[a-z0-9]{1,32}$'
     or p_data is null or jsonb_typeof(p_data) <> 'object'
     or jsonb_typeof(p_data->'parts') is distinct from 'array'
     or jsonb_typeof(p_data->'matches') is distinct from 'array' then
    return jsonb_build_object('ok', false, 'error', 'datos_invalidos');
  end if;

  if octet_length(p_data::text) > 1048576 then
    return jsonb_build_object('ok', false, 'error', 'demasiado_grande');
  end if;

  p_data := jsonb_set(p_data, '{id}', to_jsonb(p_id));

  select * into v_cur from public.tournaments where id = p_id for update;

  if found then
    if p_base is null or v_cur.updated_at <> p_base then
      return jsonb_build_object('ok', false, 'error', 'conflicto',
                                'data', v_cur.data, 'updated_at', v_cur.updated_at);
    end if;
    update public.tournaments
       set name = left(coalesce(p_data->>'name', ''), 200), data = p_data, updated_at = now()
     where id = p_id
    returning updated_at into v_new;
  else
    if p_base is not null then
      return jsonb_build_object('ok', false, 'error', 'borrado');
    end if;
    insert into public.tournaments (id, name, data)
    values (p_id, left(coalesce(p_data->>'name', ''), 200), p_data)
    on conflict (id) do nothing
    returning updated_at into v_new;
    if v_new is null then  -- otro organizador lo creó en el mismo instante
      select * into v_cur from public.tournaments where id = p_id;
      return jsonb_build_object('ok', false, 'error', 'conflicto',
                                'data', v_cur.data, 'updated_at', v_cur.updated_at);
    end if;
  end if;

  return jsonb_build_object('ok', true, 'updated_at', v_new);
end
$$;

create function public.delete_tournament(p_code text, p_id text)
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
  delete from public.tournaments where id = p_id;
  return jsonb_build_object('ok', true);
end
$$;

-- Guarda el sorteo en vivo. Gana la última escritura, como en el prototipo.
create function public.save_draw(p_code text, p_data jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_auth jsonb := private.check_code(p_code);
  v_new  timestamptz;
begin
  if not (v_auth->>'ok')::boolean then
    return v_auth;
  end if;

  if p_data is null or jsonb_typeof(p_data) <> 'object' then
    return jsonb_build_object('ok', false, 'error', 'datos_invalidos');
  end if;

  if octet_length(p_data::text) > 262144 then
    return jsonb_build_object('ok', false, 'error', 'demasiado_grande');
  end if;

  insert into public.draws (id, data) values ('actual', p_data)
  on conflict (id) do update set data = excluded.data, updated_at = now()
  returning updated_at into v_new;

  return jsonb_build_object('ok', true, 'updated_at', v_new);
end
$$;

-- Supabase concede execute a anon por defecto: se quita y se da solo donde corresponde.
revoke all on function
  public.verify_code(text),
  public.save_tournament(text, text, jsonb, timestamptz),
  public.delete_tournament(text, text),
  public.save_draw(text, jsonb)
from public, anon, authenticated;

grant execute on function
  public.verify_code(text),
  public.save_tournament(text, text, jsonb, timestamptz),
  public.delete_tournament(text, text),
  public.save_draw(text, jsonb)
to anon, authenticated;
