# Bloque 2 — Auden Connect

## Hecho

- Auden Connect sustituye el arranque y selector BitChord Connect. El servicio Electron `serveConnect` quedó desactivado y los módulos anteriores de interfaz se eliminaron; parte del código desktop antiguo sigue inactivo en el árbol por compatibilidad de tipos.
- El cliente se portó desde Auden Web; la copia del cliente conserva el código web salvo la ruta de importación. `shared/src/auden-connect` coincide byte a byte con la implementación web compartida.
- El cliente convierte `https://auden-connect.yahelloppez.workers.dev` a WSS. La plataforma se identifica como `pc` y el dispositivo como `Auden PC`; se adaptó el control del reproductor de PC. El nombre de usuario de Spotify es opcional.
- Se excluyen de la lista las fuentes locales `disk:` y `src:`. Se mantienen las guardas existentes de historial, Discord, party y persistencia local.
- La regla de consumo de memoria solicitada se añadió a “Reglas de consumo” de `docs/AUDEN_PC_BRIEF.md`.

## Capturas

El script `pnpm shots --connect-only` genera escenas de prueba sin conexión de red. Se verificó en el DOM que el selector presenta tres dispositivos y uno activo.

- [Selector de dispositivos, 1440×900](../../shots/connect-devices-1440x900.png)
- [Selector de dispositivos, 1100×720](../../shots/connect-devices-1100x720.png)
- [Reproductor remoto, 1440×900](../../shots/connect-remote-1440x900.png)
- [Reproductor remoto, 1100×720](../../shots/connect-remote-1100x720.png)

## Validación y límites

- Typecheck del workspace con concurrencia 1: correcto.
- Vitest con `--maxWorkers=2`: shared 34, app 554 y desktop 38 pruebas pasaron. App mostró advertencias de happy-dom y red ya presentes en la línea base.
- Build del workspace con concurrencia 1 y `VITE_PARTY_SERVER_URL=http://127.0.0.1:9`: correcto. `desktop build:app`: correcto.
- Smoke contra el servidor WSS: recibió `welcome` con protocolo 2 en una sala aleatoria. Al cerrar el WebSocket, Node emitió un error y el comando terminó con código 1; no se considera una prueba de cierre limpio ni una comprobación entre dos dispositivos.
- `BITCHORD_ADDON_AUTH_URL` no estaba configurado. La URL de party usada para el build fue una dirección local de prueba, no un servicio real. No hubo despliegue.
- Quedan pendientes la auditoría visual del usuario y la prueba de conexión entre dispositivos reales. Las comprobaciones disponibles no demuestran paridad empírica de extremo a extremo.
- No quedaron servidores, ventanas Electron ni navegadores abiertos tras las comprobaciones.

## Diferencias PC respecto a Auden Web

`shared/src/auden-connect` es idéntico a `web/shared/src/connect`. En `app/src/auden/connect`, `client.ts`, `optimistic*.ts`, `store.ts`, `roomId.test.ts` y `useConnectSession.ts` solo cambia la ruta de importación (`@bitchord/shared/auden-connect`). Difieren, por adaptación a PC:

- `session.ts`: plataforma `pc` y nombre `Auden PC` en Electron; `isShareable` local (el modelo `Track` de PC no tiene `source`) que filtra `disk:`, `src:`, `auden:local:`, `auden:clip:` y fuentes que no sean YouTube; la carga remota usa `connectPlayer.load` en lugar de `partyPlayer`; `isRestoredPlayback` sustituye a `isRestoringLastSession`.
- `session.test.ts` (incluye el test del filtro de pistas locales/addon) y `mirror.test.ts`: mocks adaptados al motor de reproducción de PC; el volumen del sistema de PC se mantiene aparte del volumen remoto.
