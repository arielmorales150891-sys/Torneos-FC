-- Vistas en vivo: los clientes reciben los cambios de torneos y sorteo.
-- El evento solo avisa; el cliente vuelve a leer la fila (no depende del tamaño del payload).
alter publication supabase_realtime add table public.tournaments, public.draws;
