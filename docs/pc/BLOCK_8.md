# Bloque 8 — parcial

## Hecho

- Objetivo `.rpm` añadido (`electron-builder.yml`), con `rpm` instalado en CI y el artefacto incluido; `homepage` en `desktop/package.json` (sin él el `.deb` no se construía).
- AppImage x64 construido en local: `desktop/release/Auden-1.11.0-linux-x86_64.AppImage` (con `VITE_PARTY_SERVER_URL` de relleno: **no distribuir ese binario**).

## Sin comprobar / pendiente

- `.deb` y `.rpm` no se construyen en esta máquina: el `fpm` que trae electron-builder necesita `libcrypt.so.1` (paquete `libxcrypt-compat` en Fedora). No se instaló nada. CI (Ubuntu) no se ha ejecutado (sin push).
- El AppImage no se ha arrancado.
- Offline: se conserva la biblioteca de descargas de BitChord PC; falta el modo offline automático/manual, la cola y carpeta de Auden y la playlist offline unificada.
- Google Drive y Last.fm/ListenBrainz: opcionales, decisión del dueño; no hechos.

## Actualización 2026-12-22

Hecho el modo sin conexión automático y manual (`app/src/auden/offline/state.ts`), con tests; la detección no se ha probado cortando la red real. Las descargas siguen siendo las de BitChord PC. Ver `MOVIL_VS_PC.md`.
