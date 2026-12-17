# Bloque 3a — Biblioteca local, playlists propias y lógica Spotify

El bloque 3 se dividió: 3a (esta entrega) trae la lógica y las pruebas de Auden Web y la interfaz base de la biblioteca; 3b trae las pantallas del móvil 1.14–2.4.

## Hecho en 3a

- **Lógica de la biblioteca** (`app/src/auden/library/`): carpetas (`roots`), indexador con Worker (`scan/*`), identidad, grupos (artistas/álbumes/géneros/carpetas), índice de enlaces archivo↔stream, resolutor local e identificador, copiados de Auden Web con sus pruebas. Nueva dependencia: `music-metadata`.
- **Playlists propias** (`app/src/auden/playlists/`): store, formatos M3U8/XSPF/Auden JSON (`files`), orden, portadas por mosaico, emparejado, reconciliación, transferencia, `cloudSaver` y sincronización automática, con sus pruebas. `auden/jobs/jobs.ts` y `JobBanner`.
- **Spotify** (`app/src/data/spotify/`): `matches`, `retry`, `failure`, `libraryCache`, `songJson`, `open` con pruebas. El contrato del puente (`shared/src/bridge`) ganó `spotify.library`, `SpotifyAlbum/Artist`, `SpotifyErrorKind`, `detail`, `spotify.albums/artists`; la extensión aún no atiende esos dos métodos (3b).
- **Modelo de pistas**: `Track.source` y `Track.spotifyId`, y `playback/source.ts` (ids `auden:local:` / `auden:clip:`, medio de reproducción) con sus 23 pruebas.
- **Interfaz** (partiendo de Auden Web, adaptada a los componentes de PC): páginas `/local` (Canciones, Artistas, Álbumes, Géneros, Carpetas, Playlists) y `/local/playlist/:id`, hoja de revisión, `GroupList`, `OnDeviceMark`, `PlaylistsTab`, `SaveToDeviceButton`. La barra lateral muestra "En este dispositivo" y las listas propias en la sección Biblioteca también sin sesión. Arranque del runtime local, auto-sync y banner de trabajos en `AppShell`.
- Textos: 89 claves nuevas en los 18 idiomas (catálogos de `app/src/auden/backup/ui/messages`), tomadas de Auden Web.

## Decisiones y diferencias con la Web

- El acceso a carpetas usa la File System Access API como la web (Chromium de Electron la incluye). Falta validar permisos de carpeta dentro de Electron (3b).
- `auden/offline/{runtime,keepUpdatedLive}.ts` son stubs (`supported: false`); las copias offline llegan en el bloque 8. `settings.ts` es copia exacta.
- `cloudDeps.ts`: el callback de lectura de Spotify de PC no da `nextOffset`; se usa el número de pistas leídas como aproximación.
- Se retiró el botón Offline de `LocalPlaylistPage` (no hay UI offline en PC todavía).
- `queries.test.ts` y `clipNetwork.test.ts` de la carpeta Spotify no se portaron: dependen de partes de `queries.ts`/`canvas.ts` de la Web que PC no tiene (lecturas resumibles, red de clips). Entran en 3b/5.

## Pendiente para 3b (no hecho)

Interfaz del móvil 1.14–2.4: selección múltiple con barra flotante (`SongSelectionBar.kt`), editor de playlist con nombre, descripción y portada (`EditPlaylistSheet.kt`), creador de portadas con plantillas, texto, stickers y filtros (`ui/cover/CoverCreator.kt`, `CoverRenderer.kt`, `CoverStickers.kt`, `CoverDesign.kt`, `CoverImageFx.kt`, `CoverCropper.kt`), flujo crear/importar desde archivo, Spotify, YouTube Music o enlace (`NewPlaylistFlow.kt`, `TransferScreen.kt`, `dev/auden/transfer/*`), guardar entidades sin cuenta, deshacer emparejamientos incorrectos y revisión de coincidencias de Spotify (`SpotifyImportAlert.kt`); motor de reproducción de archivos locales en el reproductor de PC (hoy el reproductor solo reproduce YouTube; las pistas locales se filtran en Connect); manejadores `spotify.albums/artists` en la extensión.

## Capturas (1440×900 y 1100×720, `pnpm shots --library-only`)

`shots/library-*.png` (canciones de fixture), `shots/library-playlists-*.png`, `shots/playlist-detail-*.png`. Las capturas de editor, creador de portadas, selección múltiple, importación y revisión Spotify llegan con 3b.

## Validación

Typecheck del workspace, build con `VITE_PARTY_SERVER_URL=http://127.0.0.1:9` y vitest (`--maxWorkers=2`): ver el commit. Sin comprobar contra servicios reales (YouTube, Spotify) ni con carpetas de música reales en Electron.
