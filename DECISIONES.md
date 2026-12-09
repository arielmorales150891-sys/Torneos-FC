# Decisiones

Registro de decisiones de la migración a Supabase y GitHub Pages. Las reglas generales están en `CLAUDE.md`.

## 2026-12-09 · Estructura y acceso

### Estructura del repositorio

```
prototipo/        prototipo original (index.html + imágenes). Solo referencia, no se edita.
web/              sitio estático que publica GitHub Pages
  index.html      mismo marcado y estilos del prototipo
  assets/         logo.webp, cancha.webp, cancha-s.webp
  js/logica.js    lógica del torneo copiada sin cambios del prototipo
  js/datos.js     capa Supabase: lectura, Realtime, guardado, código de acceso
  js/app.js       vistas y eventos del prototipo
  js/config.js    URL del proyecto y clave anon (públicas)
supabase/
  migrations/     esquema, acceso, funciones RPC, Realtime
tests/            node:test, sin dependencias
.github/workflows/pages.yml   pruebas y despliegue de web/
```

- Sin paso de build: módulos ES nativos; Supabase JS desde CDN con versión fija.
- `web/js/logica.js` se extrajo línea por línea de `prototipo/index.html`. Antes de cambiarlo hay que ampliar `tests/calendario.test.js`, que fija el comportamiento actual (cantidad de partidos, mínimo de partidos seguidos, orden exacto de referencia, global y penales, desempates).

### Datos

- `public.tournaments (id text, name text, data jsonb, updated_at timestamptz)`.
  `id` con el formato de `uid()` del prototipo: `^[a-z0-9]{1,32}$`. `name` se toma de `data->>'name'` en el servidor.
- `public.draws (id text default 'actual', data jsonb, updated_at timestamptz)`: un solo sorteo en vivo, como el prototipo.
- Realtime (`supabase_realtime`) en ambas tablas. El evento solo avisa: el cliente vuelve a leer la fila, para no depender del tamaño del payload.

### Acceso

- Lectura pública sin cuentas: RLS con política `select` para `anon` y `authenticated`; sin `insert/update/delete` para esos roles.
- Los códigos viven en `private.access_codes (label, code_hash, created_at, last_used_at)`, en un esquema que la API no expone. Hash bcrypt con pgcrypto (`extensions.crypt` + `gen_salt('bf')`), código normalizado con `lower(trim())`.
- Un código por amigo. Se crea solo desde el editor SQL de Supabase con `select private.add_code('Nombre');`, que genera 12 caracteres sin ambiguos (unos 59 bits), con formato `xxxx-xxxx-xxxx`, y lo muestra una sola vez. Se revoca con `delete from private.access_codes where label = 'Nombre';`. Ningún código entra al repositorio.
- Al validar se ignoran mayúsculas, espacios y guiones (`private.normalize_code`). bcrypt con costo 8.
- Un acierto borra los fallos previos de esa IP.
- Límite de intentos en `private.access_failures (client, at)`:
  - 5 fallos por IP en 15 minutos (IP de `cf-connecting-ip`, si no, primer valor de `x-forwarded-for`);
  - techo global de 50 fallos en 15 minutos, por si la IP se falsifica. Se acepta que un atacante pueda bloquear la edición 15 minutos.
  - Hay que verificar en el proyecto real qué cabecera llega a `request.headers`.
- Las funciones no lanzan excepción por código inválido: devuelven `{ok:false, error}`. Una excepción desharía el registro del intento fallido.

### Migraciones

`supabase/migrations/`: `…01_esquema.sql`, `…02_acceso.sql`, `…03_funciones.sql`, `…04_realtime.sql`.
Se prueban con `npm run test:sql`: levanta un Postgres temporal, simula lo que Supabase ya trae (`tests/sql/stub_supabase.sql`: roles `anon` y `authenticated`, esquema `extensions`, privilegios por defecto, publicación `supabase_realtime`), aplica las migraciones y corre `tests/sql/acceso.sql`.

### Funciones RPC (`security definer`, `search_path = ''`, `execute` solo para anon/authenticated)

| Función | Uso |
|---|---|
| `verify_code(p_code)` | Entrar como organizador; devuelve `{ok, label}` |
| `save_tournament(p_code, p_id, p_data, p_base)` | Upsert con control de versión: `p_base` es el `updated_at` leído. Si no coincide, devuelve `conflicto` con la versión vigente. Máximo 1 MB. |
| `delete_tournament(p_code, p_id)` | Borra un torneo |
| `save_draw(p_code, p_data)` | Guarda el sorteo en vivo; gana la última escritura |

- Errores posibles: `codigo_invalido`, `demasiados_intentos`, `datos_invalidos`, `demasiado_grande`, `conflicto` (incluye `data` y `updated_at` vigentes), `borrado` (se intentó actualizar un torneo que otro borró).
- `save_tournament` fuerza `data.id = p_id`.
- `updated_at` se usa como token de versión y el cliente lo guarda como texto exacto (convertirlo a `Date` pierde microsegundos).
- Ante un conflicto, el cliente recarga la versión del servidor y avisa: «Otro organizador cambió este torneo; se recargó».

### Interfaz

- Sin código: vista pública (lista, `#ver-<id>` en vivo, `#sorteo`). Con código: modo organizador del prototipo.
- El código se recuerda en `localStorage` (`fc-codigo`) con botón «Salir».
- Enlace para compartir: la URL de GitHub Pages con `#ver-<id>`.
- El torneo de ejemplo es local y no se publica.
- Importación desde el modal «Respaldo»: acepta un torneo suelto o el volcado completo `{cur, list, draw}` de `fc-torneos-v1`. Si el id existe, recibe uno nuevo. Los respaldos no se suben al repositorio (tienen nombres reales).

## 2026-12-09 · Proyecto Supabase y app

- Proyecto `torneos-fc` (ref `gczsfchhyhduawcyivxs`), región `us-east-1`, en la organización de Vercel del usuario. Migraciones aplicadas con los nombres `esquema`, `acceso`, `funciones`, `realtime`; se comprobó que el código de las funciones remotas es idéntico al del repositorio.
- La app usa la clave publicable (`sb_publishable_…`) en `web/js/config.js`.
- IP del cliente verificada contra la API real: llega `cf-connecting-ip`. Un `X-Forwarded-For` falso se ignora y un `CF-Connecting-IP` falso lo rechaza Cloudflare, así que el límite por IP no se puede esquivar cambiando cabeceras.
- Avisos esperados del panel de Supabase: las 4 RPC son `security definer` ejecutables por anon (son la única vía de escritura) y las tablas de `private` tienen RLS sin políticas (nadie debe leerlas por la API).
- Supabase JS 2.120.0 (UMD) desde jsDelivr con `integrity` (SRI). Si se actualiza la versión, hay que recalcular el hash.
- Conflictos: si dos organizadores guardan el mismo torneo a la vez, gana el primero; el otro recibe aviso y su pantalla carga la versión del servidor (su último cambio se pierde y hay que repetirlo).
- Cambios remotos mientras se escribe en un campo: se aplican al salir del campo, para no quitar el foco.
- Orden de la lista de torneos: por nombre.
- El modal «Respaldo» está disponible también antes de generar el calendario, para poder importar.

### Pendiente

- Ubicación de los respaldos JSON del prototipo.
- En Settings → Pages del repositorio, cambiar la fuente a «GitHub Actions» antes de fusionar en `main` (hoy Pages sirve el `index.html` de la raíz, que pasó a `prototipo/`).
