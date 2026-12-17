# Bloque 0 — Arranque e inventario

## Hecho

- Instaladas dependencias con `pnpm install --frozen-lockfile` y Playwright como herramienta de capturas (`pnpm` workspace devDependency).
- Creado `pnpm shots`: abre el build de `app/` con Vite Preview, desactiva movimiento, bloquea solicitudes externas y guarda cinco vistas de referencia en ambos tamaños. También levanta una ruta temporal de desarrollo solo para screenshots, `app/shots.html`, que usa `fixtures/innertube/browse-home.json` con el mapper real `mapHome` y los componentes reales `AppShell`/`Shelves`; sus carátulas SVG son datos locales deterministas. Esta ruta no se importa en el build de producto.
- Inventario y secuencia de bloques propuestos en `docs/AUDEN_PC_PLAN.md`.
- Capturas actuales: `shots/home-1440x900.png`, `shots/new-1440x900.png`, `shots/search-1440x900.png`, `shots/library-playlists-1440x900.png`, `shots/settings-1440x900.png`, `shots/home-fixture-1440x900.png` y las seis variantes `*-1100x720.png`. `shots/` está ignorado por Git, según el pedido. Se verificaron visualmente Home (estado sin extensión), Settings (contenido real de ajustes) y Home con baldas, títulos, metadatos y carátulas de fixture. `file` confirmó dimensiones exactas 1440×900 y 1100×720.

## Límite de capturas

Estas son capturas deterministas de Chromium, no de la ventana Electron. Las cinco rutas del build muestran el estado sin extensión y Settings; la ruta separada `home-fixture` representa el Home real de BitChord PC con datos crudos que ya existen en el repo, procesados por el mapper de producción y dibujados por sus componentes, con imágenes locales sintéticas. El fixture solo valida la presentación de baldas; no pretende probar la integración online ni representa playback, cuenta, Spotify, Connect o resultados reales de servicios. Los demás fixtures crudos continúan cubriendo mappers en sus pruebas. En bloques posteriores se añadirán pantallas y datos de fixture de las áreas que cambien.

## Verificación del arranque (resultado del Lead)

- `pnpm typecheck`: pasó.
- `pnpm test`: pasó (shared: 4, app: 361, desktop: 38). happy-dom imprimió errores de red/abort del test, pero el proceso concluyó exitosamente.
- `VITE_PARTY_SERVER_URL=http://127.0.0.1:9 pnpm build`: pasó. La URL inválida solo satisface la comprobación de variable durante el build local; no prueba conexión al servicio. Quedó el aviso esperado de `BITCHORD_ADDON_AUTH_URL` sin configurar.
- `pnpm --dir app dev --host 127.0.0.1`: respondió HTTP 200.
- `pnpm --dir desktop dev`: el proceso Electron inició con mensajes de Wayland/Vulkan; no se verificó la ventana visualmente.
- Intento adicional de smoke check con Playwright: se observó `tray.html`, pero no se confirmó la ventana principal ni su renderer.
- `pnpm shots`: produjo las doce capturas indicadas en un build existente. El navegador es Chromium headless de Playwright; requests remotas bloqueadas.

## Decisiones y pendiente

- La lista definitiva propuesta mantiene los bloques 1–8 del encargo y separa las capacidades por destino en `docs/AUDEN_PC_PLAN.md`; queda a la espera de auditoría del Product Owner.
- La matriz móvil→Web de `docs/AUDEN_PC_PLAN.md` marca algunas comparaciones como pendientes de verificar; el inventario exhaustivo y el arranque visual de Electron siguen pendientes.
- Las capacidades móviles ligadas a Android se marcan como no automáticas en PC. Cualquier pantalla sin equivalente claro se llevará al informe del bloque para decisión.
