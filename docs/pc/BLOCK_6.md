# Bloque 6 — Auden DJ

## Hecho

- Lógica y UI del DJ de Auden Web en `app/src/auden/dj/` (planificador, parser, gusto, pool, sesión, frases es/en, proxy de voz, anillo, tarjeta, menú) con sus pruebas, más `playback/clips.ts` y `lib/frames.ts`.
- Puerta `djPlayer` en `state/player.ts`: apaga barajar/repetir/AutoPlay durante la sesión y los devuelve al parar o cuando empieza otro contexto (reproducir, radio, Listen Together, Auden Connect, espejo). Los clips se liberan al salir de la cola. El motor reproduce `auden:clip:` desde memoria.
- Tarjeta del DJ arriba en Home, pantalla del DJ en el reproductor a pantalla completa (malla propia `DjMeshBackdrop`, la de PC no admite paletas), botón del DJ en el hueco de Up Next, ajustes en `/settings/dj`.
- Textos en los 18 idiomas (las claves nuevas de ajustes solo en es/en; el resto usa inglés).

## Voz (limitación)

La clave de Fish vive solo en el servidor. La app de escritorio lee `VITE_DJ_VOICE_URL`. El proxy actual de la web (`web/functions/api/dj/voice.ts`) solo acepta el mismo origen, así que **la voz en Electron no funcionará hasta que el servidor admita el origen de escritorio** (cambio en el repo de Auden, no hecho: es solo lectura aquí). Sin voz el DJ muestra las frases en pantalla.

## Falta del móvil (2.0–2.4)

No portado: `DjInterpreter` (planificación con modelo), sets guardados (`DjSavedSets`), baldas y portadas del DJ (`DjShelves`, `DjCoverArt`), DJ offline (`OfflineVoice`, frases descargadas) y `DjPronunciation`/`NameLookup`.

## Sin comprobar

Ninguna sesión real de DJ (YouTube, voz, audio en Electron). Capturas: solo la tarjeta del Home; la pantalla del DJ no tiene captura.

## Actualización 2026-12-22

Ya portados: sets guardados y recientes, estantes del DJ y página `/dj`, peticiones de álbum, playlist y descubrimientos. Sigue faltando `DjInterpreter`, el DJ sin conexión con frases descargadas y `NameLookup`. La voz sigue como se describe arriba: falta que el proxy admita el origen de escritorio. En modo sin conexión no se pide voz. Ver `MOVIL_VS_PC.md`.
