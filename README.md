# Torneos FC

Organizador de torneos de EA FC: calendario sin partidos seguidos, ida y vuelta, llaves, posiciones y sorteo en vivo.
Sitio estático en GitHub Pages (`web/`) con datos en Supabase. Lectura pública; para organizar hace falta un código de acceso, que se escribe en `…/#organizador` (las vistas públicas no muestran ninguna entrada de organizador).
Los participantes pueden inscribirse con un formulario que el organizador abre en Configurar → Inscripciones.

## Códigos de acceso

En el editor SQL del proyecto Supabase:

```sql
-- Crear (muestra el código una sola vez; pásaselo a tu amigo)
select private.add_code('Diego');

-- Ver quién tiene código y cuándo lo usó
select label, created_at, last_used_at from private.access_codes;

-- Revocar
delete from private.access_codes where label = 'Diego';
```

## Pruebas

```bash
npm test            # lógica del calendario
npm run test:sql    # migraciones en un Postgres temporal (necesita PostgreSQL instalado)
```

Más detalle en `DECISIONES.md`.
