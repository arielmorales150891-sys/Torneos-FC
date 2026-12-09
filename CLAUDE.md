# Torneos FC: migración a Supabase y GitHub Pages

## Contexto
App web para gestionar torneos de EA FC en PS5. El prototipo funcional está en `prototipo/`. Conserva su lógica (calendario, ida y vuelta, llaves, sorteo, vistas en vivo) y su diseño; reemplaza solo el almacenamiento.

## Objetivo
- Un proyecto Supabase nuevo y dedicado.
- Sitio estático en GitHub Pages (GitHub Actions), con Supabase JS y solo la clave anon.

## Acceso
- Lectura pública, sin cuentas.
- Para crear y editar basta un código de acceso: sin correos ni cuentas.
- Tabla `access_codes` (label, code_hash con pgcrypto). Un código por amigo; se revoca borrando su fila.
- Escritura solo mediante funciones RPC `security definer` que validan el código y limitan los intentos fallidos.
- RLS: solo lectura pública, sin escritura directa.
- El navegador recuerda el código ingresado. Nunca guardar códigos en el repositorio.

## Datos
- `tournaments`: id, name, data jsonb, updated_at.
- `draws`: id, data jsonb, updated_at.
- Realtime para las vistas en vivo.
- Importar los respaldos JSON del prototipo.

## Reglas
- Interfaz en español.
- Migraciones SQL en `supabase/migrations`.
- Prueba la lógica del calendario antes de cambiarla.
