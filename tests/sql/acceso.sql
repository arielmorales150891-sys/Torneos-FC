-- Pruebas de RLS, permisos y funciones de escritura. Se ejecutan con psql -v ON_ERROR_STOP=1.
-- Cada bloque falla con una excepción si algo no se cumple.

create function pg_temp.eq(a anyelement, b anyelement, msg text) returns void language plpgsql as $$
begin if a is distinct from b then raise exception 'FALLA: % (esperado %, obtenido %)', msg, b, a; end if; end $$;

create function pg_temp.denied(sql text, msg text) returns void language plpgsql as $$
begin
  execute sql;
  raise exception 'FALLA: % debía estar prohibido', msg;
exception when insufficient_privilege then null;
end $$;

-- Códigos creados como administrador (fuera del repositorio)
create temp table codes as select private.add_code('Diego') as diego, private.add_code('Kevin') as kevin;
grant select on codes to anon;
select pg_temp.eq((select diego ~ '^[a-hj-km-np-z2-9]{4}-[a-hj-km-np-z2-9]{4}-[a-hj-km-np-z2-9]{4}$' from codes), true, 'formato del código');
select pg_temp.eq((select count(*) from private.access_codes where code_hash like '$2a$08$%'), 2::bigint, 'hash bcrypt');

-- ---------- como anon ----------
grant execute on function pg_temp.eq(anyelement, anyelement, text), pg_temp.denied(text, text) to anon;
select set_config('request.headers', '{"x-forwarded-for":"1.1.1.1, 10.0.0.1"}', false);
set role anon;

select pg_temp.eq((select count(*) from public.tournaments), 0::bigint, 'anon lee torneos');
select pg_temp.denied($$insert into public.tournaments (id, data) values ('x', '{"parts":[],"matches":[]}')$$, 'insert directo');
select pg_temp.denied($$update public.draws set data = '{}'$$, 'update directo');
select pg_temp.denied($$delete from public.tournaments$$, 'delete directo');
select pg_temp.denied($$select * from private.access_codes$$, 'leer códigos');
select pg_temp.denied($$select private.add_code('Intruso')$$, 'crear códigos');
select pg_temp.denied($$select private.check_code('x')$$, 'check_code directo');

-- verify_code: normaliza mayúsculas, guiones y espacios
select pg_temp.eq(public.verify_code((select upper(diego) from codes)), '{"ok":true,"label":"Diego"}'::jsonb, 'código válido en mayúsculas');
select pg_temp.eq(public.verify_code((select replace(kevin, '-', ' ') from codes)), '{"ok":true,"label":"Kevin"}'::jsonb, 'código con espacios');
select pg_temp.eq(public.verify_code('nada-nada-nada'), '{"ok":false,"error":"codigo_invalido"}'::jsonb, 'código inválido');
select pg_temp.eq(public.verify_code(null), '{"ok":false,"error":"codigo_invalido"}'::jsonb, 'código nulo');

-- save_tournament
create temp table v (k text primary key, t timestamptz);
grant all on v to anon;
select pg_temp.eq(public.save_tournament((select diego from codes), 'abc123',
  '{"id":"otro","name":"Copa","parts":[],"matches":[]}', null)->>'ok', 'true', 'crear torneo');
insert into v select 'a', updated_at from public.tournaments where id = 'abc123';
select pg_temp.eq((select data->>'id' from public.tournaments where id = 'abc123'), 'abc123', 'data.id forzado al id');
select pg_temp.eq((select name from public.tournaments where id = 'abc123'), 'Copa', 'name desde data');

select pg_temp.eq(public.save_tournament((select diego from codes), 'abc123',
  '{"name":"Copa","parts":[],"matches":[]}', null)->>'error', 'conflicto', 'crear con id existente');

select pg_temp.eq(public.save_tournament((select kevin from codes), 'abc123',
  '{"name":"Copa 2","parts":[],"matches":[]}', (select t from v where k = 'a'))->>'ok', 'true', 'actualizar con versión correcta');
select pg_temp.eq((select name from public.tournaments where id = 'abc123'), 'Copa 2', 'nombre actualizado');

select pg_temp.eq(public.save_tournament((select diego from codes), 'abc123',
  '{"name":"Pisa","parts":[],"matches":[]}', (select t from v where k = 'a')) - 'updated_at',
  '{"ok":false,"error":"conflicto","data":{"id":"abc123","name":"Copa 2","parts":[],"matches":[]}}'::jsonb,
  'versión vieja: conflicto con la vigente');
select pg_temp.eq((select name from public.tournaments where id = 'abc123'), 'Copa 2', 'el conflicto no escribe');

-- el updated_at devuelto sirve como p_base tal cual (precisión de microsegundos)
select pg_temp.eq(public.save_tournament((select diego from codes), 'abc123',
  '{"name":"Copa 3","parts":[],"matches":[]}',
  ((select to_jsonb(updated_at) from public.tournaments where id = 'abc123')#>>'{}')::timestamptz)->>'ok', 'true',
  'token de versión como texto');

select pg_temp.eq(public.save_tournament((select diego from codes), 'ABC', '{"parts":[],"matches":[]}', null)->>'error', 'datos_invalidos', 'id inválido');
select pg_temp.eq(public.save_tournament((select diego from codes), 'zz', '{"parts":{}}', null)->>'error', 'datos_invalidos', 'forma inválida');
select pg_temp.eq(public.save_tournament((select diego from codes), 'zz',
  jsonb_build_object('parts', '[]'::jsonb, 'matches', '[]'::jsonb, 'x', repeat('a', 1100000)), null)->>'error', 'demasiado_grande', 'tamaño máximo');
select pg_temp.eq(public.save_tournament('malo', 'zz', '{"parts":[],"matches":[]}', null)->>'error', 'codigo_invalido', 'guardar sin código');
select pg_temp.eq((select count(*) from public.tournaments where id = 'zz'), 0::bigint, 'nada guardado con errores');

-- delete_tournament y guardado sobre un torneo borrado
select pg_temp.eq(public.delete_tournament('malo', 'abc123')->>'error', 'codigo_invalido', 'borrar sin código');
select pg_temp.eq(public.delete_tournament((select kevin from codes), 'abc123')->>'ok', 'true', 'borrar');
select pg_temp.eq((select count(*) from public.tournaments), 0::bigint, 'torneo borrado');
select pg_temp.eq(public.save_tournament((select diego from codes), 'abc123',
  '{"parts":[],"matches":[]}', now())->>'error', 'borrado', 'guardar un torneo borrado');

-- save_draw
select pg_temp.eq(public.save_draw((select diego from codes), '{"n":1}')->>'ok', 'true', 'guardar sorteo');
select pg_temp.eq(public.save_draw((select diego from codes), '{"n":2}')->>'ok', 'true', 'sobrescribir sorteo');
select pg_temp.eq((select data from public.draws where id = 'actual'), '{"n":2}'::jsonb, 'sorteo vigente');
select pg_temp.eq(public.save_draw((select diego from codes), '[]')->>'error', 'datos_invalidos', 'sorteo inválido');

-- límite por IP: 5 fallos en 15 minutos bloquean incluso un código válido
select set_config('request.headers', '{"x-forwarded-for":"6.6.6.6"}', false);
select public.verify_code('x') from generate_series(1, 4);
select pg_temp.eq(public.verify_code('x')->>'error', 'codigo_invalido', 'quinto fallo');
select pg_temp.eq(public.verify_code((select diego from codes))->>'error', 'demasiados_intentos', 'IP bloqueada');
select pg_temp.eq(public.save_draw((select diego from codes), '{}')->>'error', 'demasiados_intentos', 'escritura bloqueada');

-- otra IP no se ve afectada; cf-connecting-ip tiene prioridad sobre x-forwarded-for
select set_config('request.headers', '{"cf-connecting-ip":"2.2.2.2","x-forwarded-for":"6.6.6.6"}', false);
select pg_temp.eq(public.verify_code((select diego from codes))->>'ok', 'true', 'otra IP entra');

-- un acierto borra los fallos previos de esa IP
select set_config('request.headers', '{"x-forwarded-for":"3.3.3.3"}', false);
select public.verify_code('x') from generate_series(1, 4);
select pg_temp.eq(public.verify_code((select diego from codes))->>'ok', 'true', 'acierto tras 4 fallos');
select pg_temp.eq(public.verify_code('x')->>'error', 'codigo_invalido', 'contador reiniciado');
reset role;

-- techo global: 50 fallos en 15 minutos desde cualquier IP
insert into private.access_failures (client) select 'ip' || g from generate_series(1, 50) g;
set role anon;
select set_config('request.headers', '{"x-forwarded-for":"4.4.4.4"}', false);
select pg_temp.eq(public.verify_code((select diego from codes))->>'error', 'demasiados_intentos', 'techo global');
reset role;

-- los fallos de más de 1 día se limpian solos
delete from private.access_failures;
insert into private.access_failures (client, at) values ('viejo', now() - interval '2 days');
select public.verify_code((select diego from codes));
select pg_temp.eq((select count(*) from private.access_failures), 0::bigint, 'limpieza de fallos viejos');
select pg_temp.eq((select last_used_at is not null from private.access_codes where label = 'Diego'), true, 'last_used_at');

-- revocar: borrar la fila
delete from private.access_codes where label = 'Kevin';
select pg_temp.eq(public.verify_code((select kevin from codes))->>'error', 'codigo_invalido', 'código revocado');

-- permisos de las funciones: anon solo ejecuta las 4 RPC, todas security definer con search_path fijo
select pg_temp.eq((
  select array_agg(p.proname::text order by p.proname)
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public', 'private') and has_function_privilege('anon', p.oid, 'execute')),
  array['delete_registration', 'delete_tournament', 'register', 'save_draw', 'save_tournament', 'set_signup', 'signup_info', 'signup_status', 'verify_code'],
  'funciones ejecutables por anon');
select pg_temp.eq((
  select bool_and(p.prosecdef and p.proconfig @> array['search_path=""'])
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'),
  true, 'security definer con search_path vacío');

-- Realtime
select pg_temp.eq((select array_agg(tablename::text order by tablename) from pg_publication_tables where pubname = 'supabase_realtime'),
  array['draws', 'registrations', 'tournaments'], 'tablas en supabase_realtime');

select 'OK: todas las pruebas SQL pasaron' as resultado;
