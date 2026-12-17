# Bloque 3 — Biblioteca local, playlists propias, importación y Spotify

Se entregó en dos partes: 3a (lógica y pruebas de Auden Web, interfaz base) y 3b (pantallas del móvil 1.14–2.4, más correcciones de la auditoría 3a).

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

## Hecho en 3b

- **Correcciones de auditoría**: los popovers abiertos desde la barra del reproductor se anclan encima de ella (`Menu` acepta `clearOf`); la fila activa del selector va en acento; variable `--bar-clearance` para todo scroller bajo la barra; sidebar con subcabecera "Playlists", "+" al pasar el ratón y miniaturas de 24 px; ficha de playlist con Play (acento) y Shuffle (tonal), menú "…" (Editar, Duplicar, Exportar, Revisar coincidencias, Eliminar en rojo tras separador), línea "N canciones · duración", descripción y tabla igual a la de la biblioteca (asas de arrastre y "…" solo al pasar el ratón); portadas de fixture con colores deterministas.
- **Selección múltiple** (`state/selection.ts`, `shell/SelectionBar.tsx`, `TrackList`): casillas al pasar el ratón, rango con Mayús, seleccionar todo; barra flotante de vidrio sobre el reproductor con Reproducir a continuación, Añadir a la cola, Añadir a playlist, Me gusta, Quitar de la playlist y "Hecho".
- **Editor de playlist** (`EditPlaylistDialog`, `CoverCropDialog`): nombre, descripción (`PlaylistRow.note`, como la nota de la playlist en el móvil), portada desde foto con recorte, creada en el creador o quitada. El diseño y sus imágenes se guardan para reabrirlos.
- **Creador de portadas** (`app/src/auden/cover/`): modelo y renderizador portados de `ui/cover/*` del móvil a Canvas2D: 12 fondos, 9 fuentes, 12 efectos de texto, 10 etiquetas, 30 pegatinas, 11 efectos de imagen, selección/arrastre/escala/rotación y paneles Fondo, Texto, Imagen, Etiquetas y Pegatinas.
- **Crear e importar** (`NewPlaylistDialog`): crear vacía o importar desde archivo (M3U8/XSPF/JSON), Spotify (enlace, resultado con canciones sin coincidencia) y YouTube Music (enlace o lista de la cuenta).
- **Guardar sin cuenta**: `SaveToDeviceButton` en álbum, playlist de YouTube Music y playlist de Spotify; marca "en este dispositivo" en las filas.
- **Coincidencias**: `SpotifyMatchDialog` ("Arreglar coincidencia"), `MatchReviewDialog` (estado, arreglar, deshacer, reintentar) y "Desvincular coincidencia errónea" con Deshacer para archivos locales (veto en `rejectedVideoIds`, el emparejado automático no vuelve a enlazar ese par).

## Diferencias y límites

- **Creador**: las semillas de fondos con patrón no reproducen la disposición exacta de Android (mismo algoritmo de color, distinto RNG); CORNERS usa 64 franjas en vez de la malla Gouraud 10×10; las tipografías son pilas de fuentes del sistema; efectos y sombras usan `ctx.filter`; texto con textarea en el panel (no a pantalla completa); sin pellizco; el color personalizado usa el selector nativo. Cuatro textos (`duplicate`, `gray`, `brightness`, `save_failed`) y las claves nuevas de revisión de coincidencias en 17 idiomas están traducidos sin revisión nativa.
- **Importar**: sin destino "cuenta de YouTube Music" ni privacidad (PC guarda en el dispositivo); sin preferencia de idioma de Spotify (el guardador no la recibe); sin Deezer.
- **Spotify**: se portó lo necesario de `queries.ts`; la lectura parcial/resumible de la Web sigue sin portarse. Las copias guardadas conservan solo las canciones emparejadas, así que la revisión relee la playlist de Spotify al abrir (si falla, muestra la copia guardada).
- **Copia de seguridad**: no incluye `rejectedVideoIds` ni el diseño del creador (`coverDesign`); la portada final sí.
- **Reproductor**: sigue sin motor de archivos locales (solo YouTube); las pistas locales se filtran en Connect. Pendiente: motor local, manejadores `spotify.albums/artists` en la extensión, copias offline (bloque 8).
- Los textos hardcodeados en inglés de los toasts de selección y el confirm de borrar quedan para una pasada de i18n.

## Capturas (1440×900 y 1100×720, `pnpm shots --library-only`)

`shots/library-*`, `library-playlists-*`, `playlist-detail-*`, `multiselect-*`, `playlist-editor-*`, `cover-creator-template-*`, `cover-creator-text-*`, `cover-creator-sticker-*`, `import-flow-*`, `match-review-*` (cada una en `-1440x900.png` y `-1100x720.png`). El aviso de la extensión en 1100×720 va en flujo bajo el contenido y no tapa la barra; en el fixture a veces no aparece por el momento de la sonda de la extensión.

## Validación

Typecheck del workspace, build con `VITE_PARTY_SERVER_URL=http://127.0.0.1:9` y vitest (`--maxWorkers=2`): shared 34, app 1058, desktop 34, todo en verde. Sin comprobar contra servicios reales (YouTube, Spotify) ni con carpetas de música reales en Electron.
