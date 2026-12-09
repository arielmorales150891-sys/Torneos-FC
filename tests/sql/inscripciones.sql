-- Pruebas del formulario de inscripción. Se ejecutan después de acceso.sql en la misma base.

create function pg_temp.eq(a anyelement, b anyelement, msg text) returns void language plpgsql as $$
begin if a is distinct from b then raise exception 'FALLA: % (esperado %, obtenido %)', msg, b, a; end if; end $$;
create function pg_temp.denied(sql text, msg text) returns void language plpgsql as $$
begin
  execute sql;
  raise exception 'FALLA: % debía estar prohibido', msg;
exception when insufficient_privilege then null;
end $$;

delete from private.access_failures;
create temp table c as select private.add_code('Org Inscripciones') as code;
create temp table s (k text primary key, v text);
grant select on c to anon;
grant all on s to anon;
grant execute on function pg_temp.eq(anyelement, anyelement, text), pg_temp.denied(text, text) to anon;
select set_config('request.headers', '{"cf-connecting-ip":"5.5.5.5"}', false);
set role anon;

select pg_temp.eq(public.save_tournament((select code from c), 'copa1', '{"name":"Copa Inscripción","parts":[],"matches":[]}', null)->>'ok', 'true', 'torneo base');

-- el organizador abre las inscripciones
select pg_temp.eq(public.signup_status((select code from c), 'copa1'), '{"ok":true,"open":false,"token":null}'::jsonb, 'sin abrir');
select pg_temp.eq(public.set_signup('malo', 'copa1', true)->>'error', 'codigo_invalido', 'abrir sin código');
select pg_temp.eq(public.set_signup((select code from c), 'noexiste', true)->>'error', 'no_existe', 'abrir torneo inexistente');
insert into s select 'tok', public.set_signup((select code from c), 'copa1', true)->>'token';
select pg_temp.eq((select v ~ '^[a-hj-km-np-z2-9]{16}$' from s where k = 'tok'), true, 'formato del token');
select pg_temp.eq(public.signup_status((select code from c), 'copa1')->>'token', (select v from s where k = 'tok'), 'estado con token');
select pg_temp.denied($$select * from private.signups$$, 'leer tokens');
select pg_temp.denied($$insert into public.registrations (tournament_id, name) values ('copa1', 'x')$$, 'insertar inscritos directo');

-- formulario público
select pg_temp.eq(public.signup_info('nonono'), '{"ok":false,"error":"no_existe"}'::jsonb, 'token inválido');
select pg_temp.eq(public.signup_info((select upper(v) from s where k = 'tok')), '{"ok":true,"name":"Copa Inscripción","open":true,"count":0}'::jsonb, 'info del formulario');

select pg_temp.eq(public.register((select v from s where k = 'tok'), '  Ana   María ', array['Real Madrid', ' ', 'Barcelona', 'Real Madrid', 'PSG', 'Inter'])->>'ok', 'true', 'inscribir');
select pg_temp.eq((select name || '|' || array_to_string(teams, ',') from public.registrations where tournament_id = 'copa1'),
  'Ana María|Real Madrid,Barcelona,PSG', 'nombre limpio y equipos sin vacíos ni repetidos, máximo 3, en orden');
select pg_temp.eq(public.register((select v from s where k = 'tok'), 'ana maría', null)->>'error', 'nombre_repetido', 'nombre repetido sin importar mayúsculas');
select pg_temp.eq(public.register((select v from s where k = 'tok'), '   ', null)->>'error', 'nombre_invalido', 'nombre vacío');
select pg_temp.eq(public.register((select v from s where k = 'tok'), repeat('x', 41), null)->>'error', 'nombre_invalido', 'nombre largo');
select pg_temp.eq(public.register('nonono', 'Beto', null)->>'error', 'no_existe', 'inscribir con token inválido');
select pg_temp.eq(public.register((select v from s where k = 'tok'), 'Beto', '{}')->>'ok', 'true', 'inscribir sin equipos');
select pg_temp.eq((select count(*) from public.registrations), 2::bigint, 'lectura pública de inscritos');
select pg_temp.eq(public.signup_info((select v from s where k = 'tok'))->>'count', '2', 'conteo');

-- cerrar y reabrir conserva el enlace
select pg_temp.eq(public.set_signup((select code from c), 'copa1', false)->>'open', 'false', 'cerrar');
select pg_temp.eq(public.register((select v from s where k = 'tok'), 'Cata', null)->>'error', 'cerrado', 'inscribir con formulario cerrado');
select pg_temp.eq(public.set_signup((select code from c), 'copa1', true)->>'token', (select v from s where k = 'tok'), 'reabrir con el mismo enlace');

-- el organizador borra un inscrito
select pg_temp.eq(public.delete_registration('malo', (select id from public.registrations where name = 'Beto'))->>'error', 'codigo_invalido', 'borrar inscrito sin código');
select pg_temp.eq(public.delete_registration((select code from c), (select id from public.registrations where name = 'Beto'))->>'ok', 'true', 'borrar inscrito');
select pg_temp.eq((select count(*) from public.registrations), 1::bigint, 'inscrito borrado');

-- límite por IP: 60 intentos por hora
reset role;
-- ya hay 7 intentos de esta IP en las pruebas anteriores: 7 + 52 = 59
insert into private.signup_hits (client) select '5.5.5.5' from generate_series(1, 52);
set role anon;
select pg_temp.eq(public.register((select v from s where k = 'tok'), 'Dani', null)->>'ok', 'true', 'intento 60');
select pg_temp.eq(public.register((select v from s where k = 'tok'), 'Eva', null)->>'error', 'demasiados_intentos', 'intento 61 bloqueado');
select set_config('request.headers', '{"cf-connecting-ip":"7.7.7.7"}', false);
select pg_temp.eq(public.register((select v from s where k = 'tok'), 'Eva', null)->>'ok', 'true', 'otra IP sigue pudiendo');

-- máximo 200 inscritos por torneo
reset role;
insert into public.registrations (tournament_id, name) select 'copa1', 'p' || g from generate_series(1, 197) g;
set role anon;
select pg_temp.eq(public.register((select v from s where k = 'tok'), 'Fede', null)->>'error', 'lleno', 'torneo lleno');

-- borrar el torneo borra inscritos y formulario
select pg_temp.eq(public.delete_tournament((select code from c), 'copa1')->>'ok', 'true', 'borrar torneo');
reset role;
select pg_temp.eq((select count(*) from public.registrations) + (select count(*) from private.signups), 0::bigint, 'borrado en cascada');
select pg_temp.eq(public.signup_info((select v from s where k = 'tok'))->>'error', 'no_existe', 'enlace sin torneo');

select 'OK: pruebas de inscripciones pasaron' as resultado;
