# Bloque 1 — Rebrand y cimientos

## Hecho

- La barra lateral y Electron usan la marca Auden: marca SVG de Auden Web, `Logo.png` del repo móvil para el icono de escritorio, y nombre Auden en la ventana y la bandeja. Se actualizaron los metadatos del empaquetado; el actualizador de BitChord quedó inerte hasta que exista un feed de versiones de Auden verificado.
- Se portaron desde Auden Web la base IndexedDB, el registro local de escuchas y la exportación/restauración de copias `auden-backup-FECHA.json`, con sus fixtures, pruebas y catálogos de respaldo en 18 idiomas. La importación mantiene la compatibilidad con los formatos anteriores.
- Se añadió la sección de copia de seguridad a Ajustes, con confirmación de restauración.
- Las decisiones del dueño, incluida la actualización de AutoMix para 7a, están registradas en `docs/AUDEN_PC_PLAN.md`.

## Capturas

- Ventana principal de Electron, capturada con Playwright `_electron.launch`, perfil temporal y solicitudes externas bloqueadas: `shots/electron-main-1440x900.png`. Cargó la URL interna `app://bitchord/`, mostró Auden y no mostró texto visible de BitChord.
- Home: `shots/home-1440x900.png`, `shots/home-1100x720.png`.
- Ajustes: `shots/settings-1440x900.png`, `shots/settings-1100x720.png`.
- Sección de copia de seguridad: `shots/backup-1440x900.png`, `shots/backup-1100x720.png`.
- Home con catálogo de fixture local: `shots/home-fixture-1440x900.png`, `shots/home-fixture-1100x720.png`.

## Validación y límites

- `pnpm typecheck` pasó. `pnpm test` pasó: app 491, desktop 38 y shared 4 pruebas.
- `VITE_PARTY_SERVER_URL=http://127.0.0.1:9 pnpm build` pasó. La URL local solo satisface la validación de configuración; no prueba conexión al servicio de salas. `BITCHORD_ADDON_AUTH_URL` no está configurada.
- `pnpm shots` generó las capturas indicadas sin solicitudes externas. Los fixtures son locales y no verifican servicios reales.
- El protocolo Connect de BitChord PC permanece temporalmente hasta el bloque 2, donde se sustituirá por Auden Connect según la decisión del dueño. No se verificaron conexiones reales a YouTube, Spotify ni otros servicios.
- El empaquetado e instaladores finales pertenecen al bloque 8; no se generaron instaladores en este bloque.
