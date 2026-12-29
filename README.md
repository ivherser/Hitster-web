# Hitster Web — Fase 1

Juego web tipo Hitster: cada jugador construye una línea de tiempo de canciones.
En tu turno suena un fragmento de 30 segundos sin decir cuál es, colocas la carta
en tu línea (antes/después de las que ya tienes) y si aciertas la posición te la
quedas y se revela año, título y artista. Gana quien complete el número de cartas
elegido al crear la sala (5, 8 o 10; por defecto 10).

## Cómo probarlo en local

```bash
cd ~/workspace/hitster-web
npm install
npm run dev
```

Abre la URL que imprime Vite (normalmente http://localhost:5173).
Para probar el build de producción: `npm run build && npm run preview`.

## Qué incluye la fase 1

- Pantallas completas, móvil primero y en español: inicio (crear sala / unirse
  con código), crear sala, sala de espera con código, partida y fin de partida.
- **Categorías visibles al crear la sala**: género, país, idioma y
  generación/década, con el conteo real de canciones del catálogo de prueba en
  cada opción. Las opciones con menos de 3 canciones salen deshabilitadas con
  el aviso «muy pocas», y si los filtros dejan menos de 15 canciones no se
  puede crear la partida hasta ampliarlos.
- **Catálogo de prueba**: 39 canciones reales en `src/data/catalog.json`,
  mezcla de éxitos internacionales y en español de los años 70 a hoy, cada una
  con título, artista, año, `previewUrl` de iTunes (30 s), género, país,
  idioma y década.
- **Modo demo local jugable**: varios jugadores por turnos en el mismo
  dispositivo. Cada jugador empieza con una carta en su línea; marcador en
  vivo; al colocar se revela la canción.
- Capa de datos preparada: `src/services/roomService.ts` define la interfaz
  `RoomService` con una implementación local (`LocalRoomService`).

## Catálogo y previews

Los previews se obtuvieron con la API pública de iTunes Search
(`https://itunes.apple.com/search?term=...&media=music&entity=song`), sin
cuenta ni claves. Se verificó que las 39 `previewUrl` responden (HTTP 200).

Salvedad: el año que devuelve iTunes (`releaseDate`) a veces corresponde a una
remasterización o reedición, no a la grabación original. En el catálogo de
prueba se corrigieron a mano los casos detectados (p. ej. «Stayin' Alive»,
1977; «Bailando» de Enrique Iglesias, 2014; «Mediterráneo», 1971). Al ampliar
el catálogo en la fase 2 hay que seguir revisando el año canción a canción.

## Qué queda para la fase 2

- **Multijugador real entre móviles** con Supabase: salas con código,
  sincronización de turnos y marcador en tiempo real, reconexión. Se
  implementará un `SupabaseRoomService` con la misma interfaz `RoomService`,
  y el año correcto vivirá en el servidor para que nadie lo mire en el código
  de la página.
- **Catálogo amplio etiquetado** (400-600 canciones) para que los filtros de
  género/país/idioma/década tengan donde elegir.
- Temporizador de turno, fichas de robo y bonus por acertar título/artista.
- Despliegue en Vercel.

## Despliegue (cuando Iván tenga las cuentas)

No se ha desplegado nada ni se han creado cuentas. Para publicar hará falta:

1. **Cuenta de Vercel** (gratuita): importar el proyecto o usar `vercel deploy`.
   Vite se detecta automáticamente; el build es `npm run build` y la salida
   `dist/`.
2. **Cuenta de Supabase** (gratuita): crear un proyecto y obtener su URL y su
   clave pública (anon key). Servirá también para la web de comidas.
3. Variables de entorno en Vercel (y en `.env.local` para desarrollo):

   ```
   VITE_SUPABASE_URL=<url del proyecto de Supabase>
   VITE_SUPABASE_ANON_KEY=<anon key del proyecto de Supabase>
   ```

   Sin esas variables la app funciona en modo demo local, como ahora.

## Estructura

```
src/
  App.tsx                  Pantallas y lógica de partida (demo local)
  types.ts                 Song, Filters, Player, fases
  services/roomService.ts  Interfaz de sala + implementación local
  data/catalog.json        Catálogo de prueba (39 canciones)
  styles.css               Estilos móvil primero
```
