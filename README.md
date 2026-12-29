# Mina Harker

Juego web tipo Hitster: cada jugador construye una línea de tiempo de canciones.
En tu turno suena un fragmento de 30 segundos sin decir cuál es, colocas la carta
en tu línea (antes/después de las que ya tienes) y si aciertas la posición te la
quedas y se revela año, título y artista. Gana quien complete el número de cartas
elegido al crear la sala (5, 8 o 10; por defecto 10).

Con Supabase configurado, cada jugador entra **desde su móvil a la misma sala**
con el código o el enlace compartido (`?sala=ABCDE`): sala de espera con los
jugadores entrando en vivo, turnos y marcador sincronizados y revelado a la vez
en todos los móviles. Sin Supabase, la app funciona en modo demo local, varios
jugadores por turnos en el mismo dispositivo.

## Modo competitivo

Al crear la sala se puede activar el interruptor **«Modo competitivo»**. En
este modo la lista de canciones y la línea de tiempo son **las mismas para
todos** (una única línea compartida que empieza con 1 carta revelada) y no hay
turnos: todos escuchan la misma canción y cada jugador puede intentar
colocarla cuando quiera desde su móvil. El primero que acierte la posición se
lleva el punto, la carta se añade a la línea compartida y se pasa a la
siguiente canción para todos. Si un jugador falla, queda bloqueado en esa
canción hasta la siguiente; si fallan todos, la carta se descarta revelando el
año. Gana quien primero llegue a los aciertos elegidos al crear la sala
(5, 8 o 10; por defecto 10). Tras cada revelado, la partida avanza sola a los
6 segundos (o antes con el botón «Siguiente canción»), sin depender del
anfitrión. En la demo local, el competitivo se juega pasando el dispositivo:
intenta un jugador cada vez sobre la línea compartida.

La carrera por acertar primero se resuelve con el mismo control de versión del
estado: solo cuenta la primera actualización válida; si tu intento llega
cuando otro ya acertó y la canción cambió, no se te penaliza.

## Puesta en marcha del multijugador (una sola vez)

1. **Crear la tabla en Supabase.** En el panel de Supabase, entra en
   **SQL Editor → New query**, pega entero el contenido de
   [`supabase/schema.sql`](supabase/schema.sql) y pulsa **Run**. Crea la tabla
   `rooms`, activa la seguridad por filas con políticas para la clave pública
   (leer, crear y actualizar salas; sin borrado) y publica la tabla en
   realtime para que los cambios lleguen al instante a cada móvil.
2. **Variables de entorno en Vercel.** En el proyecto de Vercel, entra en
   **Settings → Environment Variables** y añade estas dos, con los valores de
   Supabase → Project Settings → API:

   ```
   VITE_SUPABASE_URL=https://TU-PROYECTO.supabase.co
   VITE_SUPABASE_ANON_KEY=sb_publishable_...
   ```

   La segunda es la clave **publicable** (antes «anon»), pensada para ir en la
   web. La clave secreta (`sb_secret_...`) no debe ponerse nunca aquí.
3. **Redesplegar** en Vercel (Deployments → último despliegue → Redeploy, o
   fusionar una PR) para que la web recoja las variables.

Para desarrollo local, copia `.env.example` como `.env.local` con los mismos
valores. `.env.local` está en `.gitignore` y no se sube a GitHub.

## Cómo funciona la sincronización

- Una sola tabla, `rooms`: `code` (clave primaria) y `state` (jsonb con todo el
  estado de la partida: jugadores, líneas de tiempo, mazo, carta actual, turno
  y revelado), más fechas de creación y actualización.
- Cada móvil se suscribe por realtime a los cambios de su sala y aplica el
  estado recibido. Como respaldo, también sondea la sala cada 5 segundos por
  si realtime no estuviera activado.
- Para evitar que dos móviles se pisen, el estado lleva un número de
  `version`: cada actualización se condiciona a la versión leída
  (`update ... where code = ... and state->>'version' = ...`). Si afecta a
  0 filas, el cliente recarga el estado fresco y reintenta el cambio sobre él.
- Identidad sin cuentas: cada jugador tiene un id aleatorio guardado en
  `localStorage` por sala, junto a su nombre. Al recargar la página recupera
  su sitio en la partida. El anfitrión es quien crea la sala y solo él puede
  empezar la partida (y volver a la sala de espera para otra).
- El fragmento suena en el móvil del jugador de turno con su botón; los demás
  pueden escucharlo también con el suyo, sin obligación. Quien no tiene el
  turno no puede colocar carta.

**Limitación conocida:** el estado viaja entero a todos los clientes, incluido
el año de la carta actual y el mazo. La interfaz no lo muestra hasta el
revelado, pero alguien con conocimientos podría mirarlo en las herramientas
del navegador. Para partidas entre amigos es aceptable; ocultarlo de verdad
exigiría lógica en el servidor (funciones de Supabase) y queda para más
adelante si hiciera falta.

## Cómo probarlo en local

```bash
cd ~/workspace/hitster-web
npm install
npm run dev
```

Abre la URL que imprime Vite (normalmente http://localhost:5173). Con
`.env.local` relleno y la tabla creada, abre la misma sala en dos navegadores
o móviles para ver la sincronización. Para probar el build de producción:
`npm run build && npm run preview`.

## Qué incluye

- Pantallas completas, móvil primero y en español: inicio (crear sala / unirse
  con código), crear sala, sala de espera con código y enlace para compartir,
  partida y fin de partida.
- **Categorías visibles al crear la sala**: género, país, idioma y
  generación/década, con el conteo real de canciones del catálogo de prueba en
  cada opción. Las opciones con menos de 3 canciones salen deshabilitadas con
  el aviso «muy pocas», y si los filtros dejan menos de 15 canciones no se
  puede crear la partida hasta ampliarlos.
- **Catálogo de prueba**: 140 canciones reales en `src/data/catalog.json`,
  mezcla de éxitos internacionales y en español de los años 50 a hoy, cada una
  con título, artista, año, `previewUrl` de iTunes (30 s), género, país,
  idioma y década.
- **Multijugador real** con Supabase (ver arriba) y modo demo local sin él.

## Catálogo y previews

Los previews se obtuvieron con la API pública de iTunes Search
(`https://itunes.apple.com/search?term=...&media=music&entity=song`), sin
cuenta ni claves. Se verificó que las 140 `previewUrl` responden (HTTP 200).

Salvedad: el año que devuelve iTunes (`releaseDate`) a veces corresponde a una
remasterización o reedición, no a la grabación original. En el catálogo de
prueba se corrigieron a mano los casos detectados (p. ej. «Stayin' Alive»,
1977; «Bailando» de Enrique Iglesias, 2014; «Mediterráneo», 1971). Al ampliar
el catálogo hay que seguir revisando el año canción a canción.

## Qué queda para más adelante

- **Catálogo amplio etiquetado** (400-600 canciones) para que los filtros de
  género/país/idioma/década tengan donde elegir.
- Temporizador de turno, fichas de robo y bonus por acertar título/artista.
- Ocultar el año en el servidor si se quiere evitar trampas con el navegador.
- Variante de eventos históricos con la misma mecánica.

## Estructura

```
src/
  App.tsx                    Pantallas y lógica de partida (online y demo)
  types.ts                   Song, Filters, Player, RoomState, fases
  services/roomService.ts    Catálogo, filtros y códigos de sala
  services/supabaseRoom.ts   Cliente Supabase: crear/leer/actualizar/suscribir
  data/catalog.json          Catálogo de prueba (140 canciones)
  styles.css                 Estilos móvil primero
supabase/schema.sql          Tabla rooms, políticas y realtime
.env.example                 Variables necesarias (sin valores reales)
```
