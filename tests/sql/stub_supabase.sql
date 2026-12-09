-- Solo para pruebas locales: imita lo que un proyecto Supabase ya trae antes de las migraciones.
create role anon nologin;
create role authenticated nologin;
create schema extensions;
grant usage on schema extensions to public;
grant usage on schema public to anon, authenticated;
-- Igual que Supabase: privilegios amplios por defecto para anon y authenticated en public.
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on functions to anon, authenticated;
create publication supabase_realtime;
