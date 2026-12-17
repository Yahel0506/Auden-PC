# Bloque 4 — Letras

## Hecho

- **Reproducción de archivos locales** (cierra el pendiente de 3b): `YouTubeEngine.load` reproduce `auden:local:<id>` desde la biblioteca y también el archivo enlazado de una pista de YouTube (misma regla `resolveMedium` que la Web, con tiempo de espera de 5 s y vuelta al stream si falla). Se reutilizó la ruta `playLocal` del motor, sin portar `fileEngine.ts`. Las pistas de archivo no pasan por BotGuard, historial, Discord ni Listen Together; AutoMix solo mezcla pares YouTube→YouTube (`mixPolicy`), el resto corta o hace crossfade. Connect usa `isShareable` de `playback/source.ts`: no publica pistas locales y un archivo enlazado se carga al pedir su id de YouTube.
- **Extensión**: manejadores `spotify.albums` y `spotify.artists`, `spotify.library`, `problemKind` y `detail` de errores, con las pruebas de la Web; la Desktop también los sirve (`storage.session` en el shim).
- **Lógica de letras de Auden Web** (`app/src/auden/lyrics/`): proveedor y preferencia por canción, variantes guardadas, desfase por canción, letras guardadas, exportación LRC, trabajos por lotes, clave y nombres, con sus pruebas; integrada sobre el repositorio y `useLyrics` de PC sin perder lo nuevo de BitChord (sidecar de descargas, peer, filtro de instrumentales).
- **Móvil posterior a 1.13.1**: letras de YouTube Music (2.1) y "sincronizada sobre plana" ya estaban en PC; se añadió el romaji de coincidencia de títulos con kana (2.1, `romajiOf` en `providers.ts`) y las etiquetas de voz `v1:`/`v2:` en líneas LRC (2.3).
- **Interfaz** (panel de letras de PC con el diseño del móvil): selector de proveedor/variantes (`LyricsProviderDialog`, estados de fila del móvil), control de desfase por canción o global (`LyricsOffsetDialog`), botones de traducción y romanización en la cabecera (traducción al idioma de la app, `lyrics/translate.ts`), pantalla de gestión y lote (`LyricsManage`: guardadas, obtener letras de la biblioteca con trabajo en el banner, exportar LRC una a una o todas, borrar todas). Constantes del móvil aplicadas: línea no cantada 0,45, escala inactiva 0,98, traducción 0,85, transiciones con `--spring-soft`; las líneas lejanas de la actual no animan ni desenfocan.
- Textos: claves nuevas en los 18 idiomas con el mismo conjunto de claves; `LyricsSettings` ya no tiene inglés fijo.

## Decisiones y diferencias

- **Compartir letras (imagen/vídeo)**: no se hace en este bloque. La imagen estática (`LyricsShareCard.kt`, 1211 líneas) es viable en Canvas2D reutilizando el creador de portadas; el vídeo (`LyricsShareVideo.kt`) necesitaría MediaRecorder y codificación, con poco valor en escritorio. Propuesta: tarjeta PNG en un bloque posterior si lo apruebas; vídeo, no.
- El panel usa el componente `am-lyrics`: el brillo (0,62), el adelanto de scroll y el espaciado entre líneas son internos y no se pueden igualar al móvil; la traducción mantiene el tamaño relativo de la librería (no 20 sp). El desenfoque de las líneas cercanas lo pone la librería, así que "un solo blur" se cumple solo en parte.
- La traducción envía las líneas al mismo endpoint de Google que ya usaba `am-lyrics`.
- El desfase no tiene deslizador (solo pasos de 0,1 y 0,5 s, reinicio y alcance canción/todas).
- "Exportar todo" descarga un `.lrc` por elemento (la Web y el móvil tampoco hacen zip). Las letras guardadas de canciones fuera de la biblioteca no tienen título guardado: la lista dice "Canción fuera de la biblioteca" y el LRC exportado usa el id de vídeo.
- Traducciones nuevas escritas por nosotros en 17 idiomas, pendientes de revisión nativa.

## Pendiente y sin comprobar

- Ningún archivo real se reprodujo en Electron; las pruebas simulan el elemento de audio. Sin comprobar contra YouTube, Spotify, ni proveedores de letras reales (el fixture usa variantes guardadas y traducción simulada).
- AutoMix no analiza archivos enlazados (corta o hace crossfade).
- La captura "activa a mitad de scroll" se toma 150 ms tras mover la línea; un fotograma no prueba el movimiento continuo.
- El pie "Guardar esta letra" del selector queda bajo el pliegue a 1100×720 (se desplaza).

## Capturas (`pnpm shots --lyrics-only`, 1440×900 y 1100×720)

`shots/lyrics-synced-*`, `lyrics-provider-*`, `lyrics-offset-*`, `lyrics-manage-*`, `lyrics-translation-*`.

## Validación

Typecheck, build (`VITE_PARTY_SERVER_URL=http://127.0.0.1:9`) y vitest (`--maxWorkers=2`): shared 34, app 1176, desktop 34, extension 16.
