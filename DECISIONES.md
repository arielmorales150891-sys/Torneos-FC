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
- No hay torneo de ejemplo. Sin torneos, el organizador ve «Todavía no hay torneos» con «Crear torneo» e «Importar respaldo», y puede usar el Sorteo.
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

## 2026-12-09 · Inscripciones, modos de sorteo y sorteo en vivo animado

### Inscripciones

- **Excepción deliberada a «escritura solo con código»**, pedida por el usuario: `register()` deja inscribirse sin código. A cambio exige:
  - el token secreto del enlace (16 caracteres, unos 79 bits; va en el `#` de la URL, que no llega a ningún servidor);
  - que las inscripciones de ese torneo estén abiertas;
  - un límite de 60 intentos por hora y por IP, generoso porque en una misma casa o local todos comparten la IP;
  - un máximo de 200 inscritos por torneo.
- Migración `…05_inscripciones.sql`:
  - `public.registrations` (lectura pública, en Realtime);
  - `private.signups` (estado y token del formulario de cada torneo);
  - `private.signup_hits` (intentos por IP).
- Al borrar un torneo se borran sus inscritos y su formulario (`on delete cascade`).
- RPC del organizador, con código: `signup_status`, `set_signup` (abrir o cerrar; reabrir conserva el enlace), `delete_registration`.
- RPC públicas del formulario: `signup_info`, `register`.
- Nombres únicos por torneo sin distinguir mayúsculas. Equipos de preferencia: máximo 3, sin vacíos ni repetidos, en el orden elegido.
- El formulario (`#inscripcion-<token>`) oculta el encabezado de la app, muestra el logo arriba y está pensado para el celular.
- Equipos de preferencia: un campo que sugiere equipos del catálogo mientras se escribe (sin importar tildes) o acepta uno propio. Los elegidos quedan numerados, hasta 3, y se quitan con la ×. No se muestra la lista completa para no recargar el formulario.
- Una inscripción por dispositivo: tras enviar no hay opción de inscribir a otra persona y, al volver a abrir el enlace, el dispositivo ve su confirmación en vez del formulario. Es solo una ayuda de interfaz (localStorage), no un control de seguridad; el organizador puede agregar participantes a mano.
- Configurar → «Inscripciones»: abrir o cerrar, copiar el enlace, ver y quitar inscritos en vivo.
  - «Agregar inscritos a participantes» agrega solo los nombres que faltan y no asigna equipos.
  - «Usar en el sorteo» lleva al sorteo con esas inscripciones como origen.

### Sorteo

- La lógica salió de `app.js` a `web/js/sorteo.js`, con pruebas en `tests/sorteo.test.js` (incluida una de reparto uniforme).
- «Qué sortear»: parejas y equipos, solo parejas o solo equipos. Reemplaza a «Modalidad»; los sorteos guardados antes se interpretan con `kindOf()`.
- «Origen de los nombres»: desde cero o las inscripciones de un torneo. En el segundo caso la lista se llena sola y se actualiza con cada inscripción.
- Las preferencias **no** influyen en el reparto. «Usar equipos preferidos» solo arma el bombo con los equipos que pidieron, del más pedido al menos pedido; el reparto sigue siendo al azar.
- Los guardados del sorteo van en fila: dos guardados casi simultáneos podían llegar en desorden y el viejo pisaba al nuevo (lo detectó la prueba en el navegador).
- «Limpiar todo» ya no reinicia el número de sorteo, para que los espectadores reconozcan el siguiente como nuevo.

### Sorteo en vivo (`web/js/sorteo-vivo.js`)

- Escenario oscuro tipo transmisión: cuenta regresiva 3-2-1, rodillos que giran y frenan sobre cada nombre y luego sobre el equipo, y la tarjeta pasa a la grilla. Barra de progreso y botón «Saltar animación».
- Se anima cuando llega un sorteo nuevo mientras se mira, o al abrir la página si el sorteo tiene menos de 3 minutos. Con «reducir movimiento» se revela sin efectos.
- El módulo maneja su propio DOM: `render()` no lo interrumpe.
- En `#sorteo` el encabezado se compacta para que la revelación quepa en la pantalla del celular.

### Diseño

- Degradado general en un `body::before` fijo: verde cancha arriba a la izquierda y un toque coral a la derecha, en claro y oscuro con `light-dark()`. El formulario usa una versión más intensa.

### Pendiente

- Ubicación de los respaldos JSON del prototipo.

## Llaves en vivo a pantalla completa
- La pestaña Llaves (organizador y participantes) tiene «Abrir llaves en vivo», que abre `#llaves-<id>` en una ventana aparte. Esa vista muestra solo el cuadro, con el logo y el nombre del torneo arriba, y se actualiza por Realtime igual que la vista de participantes. No aparece en el torneo de ejemplo, que no está guardado.
- Cuadro en árbol con conectores, columnas por ronda y tamaño de letra calculado para que quepa en la pantalla. Un partido que recibe un pase libre se alinea con su siguiente partido. Si las columnas quedarían de menos de 150 px (celular vertical con muchas rondas), se muestra una lista por ronda, de la final hacia atrás.
- Marca los partidos «En juego», el ganador de cada llave, el global y los penales, y destaca un instante el marcador que acaba de cambiar. Muestra al campeón sobre la final y el 3er lugar debajo. Tiene un botón de pantalla completa donde el navegador lo permite.

## Entrada de organizador
- Las vistas públicas (inicio, `#ver-…`, `#sorteo`, `#llaves-…`) no muestran ningún botón de organizador.
- El organizador entra abriendo `…/#organizador`, que muestra el cuadro del código. Con el código ya guardado, esa dirección lleva directo a editar. Es solo para ocultar la entrada: la seguridad sigue en el código.

## Sorteo de grupos y llaves del torneo
- En Configurar, con formato «Eliminación directa» o «Grupos + eliminatoria» y antes de generar el calendario, aparece la tarjeta «Sorteo de grupos» o «Sorteo de llaves».
- Solo se habilita después de «Confirmar N participantes como lista final» (`t.final`). Con la lista confirmada no se pueden agregar ni quitar participantes, ni sumar inscritos; sí corregir nombres y equipos. «Editar lista» quita la confirmación y descarta el sorteo.
- Ranking de nivel opcional, del 1 al 10 (`p.lvl`, 5 por defecto):
  - Grupos: bombos por nivel, y cada bombo reparte uno por grupo.
  - Llaves: los mejores (hasta la mitad del cuadro) son cabezas de serie, ubicados con el mismo orden de siembra de las llaves, así los dos mejores solo se cruzan en la final; el resto se sortea. Con pases libres, pasan directo los mejores.
  - Sin ranking, todo es al azar. Las pantallas públicas no muestran el ranking, aunque queda en los datos del torneo, que son de lectura pública.
- El resultado se guarda en `t.seed` (con contador y fecha) y `generate()` lo usa si coincide con el formato, la lista y la cantidad de grupos (`seedFits`); si no, se comporta como antes. Lógica en `web/js/sorteo-torneo.js`, con pruebas en `tests/sorteo-torneo.test.js`.
- «Compartir sorteo en vivo» da el enlace `#sorteo-<id>`. Esa pantalla espera el sorteo y, cuando llega uno nuevo (o uno de hace menos de 3 minutos al abrirla), lo revela con cuenta regresiva y rodillos. En grupos, bombo por bombo: el participante y luego su grupo. En llaves, cruce por cruce. Tiene «Saltar animación» y respeta la preferencia de movimiento reducido. Se actualiza por Realtime como la vista de participantes.
