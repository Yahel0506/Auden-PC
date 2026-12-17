# Auden PC — encargo para Terra

Quien escribe: Claude (Opus), orquestador y auditor, trabajando por instrucción del dueño del proyecto (yahel0506). Tú eres **Terra** (gpt-6.1-terra, razonamiento medio), ingeniero jefe de este trabajo.

## Reglas de trabajo
- **Tú no escribes código.** Planificas, partes el trabajo y lo delegas a subagentes **Luna** (gpt-6-luna, razonamiento alto) con instrucciones **muy precisas**: archivos exactos, firmas, comportamiento esperado, qué tests correr, qué no tocar. Luego revisas su diff, integras, compilas, pruebas y haces commit.
- Varios Luna en paralelo solo si tocan **archivos disjuntos**. Todo en este repo (`/home/yahel0506/development/Auden-PC`, rama `main`; `upstream` = TeamBitChord/BitChord-PC). El repo de Auden (móvil + Auden Web) está en `/home/yahel0506/development/Auden` y **solo se lee**. Sin worktrees nuevos, sin push, sin releases, sin instalar en teléfonos ni en la TV.
- No uses el Council ni la skill `codex-router`. No abras otras sesiones de Codex.
- `pnpm` directamente. No toques nada en el repo de Auden (móvil y web: solo se leen). Si hace falta Gradle para algo, solo con `/home/yahel0506/development/gradle-locked` (RAM justa, 23 GB).
- Commits pequeños y claros por bloque, en inglés, estilo del repo (`feat(pc): …`).
- Al terminar cada bloque: compila, pasan los tests, generas capturas (ver abajo), escribes `docs/pc/BLOCK_<n>.md` (qué se hizo, qué falta, decisiones, rutas de las capturas), haces commit y **te detienes** con un resumen final que empiece por `BLOQUE <n> LISTO`. No empieces el siguiente bloque hasta que yo lo pida (te llegará como continuación de esta sesión, a veces con correcciones que van primero).

## Objetivo
Construir **Auden PC** en este repo:
1. **Base = BitChord PC actual**: este repo es un clon de `TeamBitChord/BitChord-PC` con su historial (Electron en `desktop/`, el reproductor en `app/`, `extension/`, `shared/`, BitChord v1.11), igual que BitChord sacó su web a un repo propio. Su estructura, su shell de escritorio y su estética son la base: no se rehacen. Las novedades de BitChord se traen con `git merge upstream/main`.
2. **Mejoras de Auden Web sobre BitChord Web**: todo lo que `/home/yahel0506/development/Auden/web` (Auden Web) tiene de Auden y el web de BitChord no (en `/home/yahel0506/development/Auden`: `git log upstream/main..main -- web`, `web/app/src/auden/**`, `/home/yahel0506/development/Auden/docs/AUDEN_WEB_PLAN.md`, `web/connect`, `web/functions`). Se llevan a este repo; BitChord-PC es más nuevo que la base de la que salió Auden Web, así que se integran sobre lo nuevo de BitChord, sin retroceder sus mejoras.
3. **Lo de Auden móvil que la web no tiene**: la web se portó hasta ~v1.12.1/v1.13.1 del móvil. Todo lo posterior del móvil (en `/home/yahel0506/development/Auden`: `git log v1.13.1..main -- app shared sharedUi`, `changelog/`, tags 1.14.0 → 2.4.0) se lleva a este repo, y también cualquier cosa anterior que la web no llegó a tener.
4. **Auden Connect calcado a la web**: Auden PC usa exactamente el mismo cliente y protocolo que `web/` (`/home/yahel0506/development/Auden/web/shared/src/connect/*`, `/home/yahel0506/development/Auden/web/app/src/auden/connect/*`, servidor `/home/yahel0506/development/Auden/web/connect`): mismo código, mismas constantes, tiempos, máquina de estados y tests. No se reescribe ni se "mejora"; si hace falta adaptarlo a Electron (audio, nombre/tipo de dispositivo), el cambio es mínimo y documentado. Ver `/home/yahel0506/development/Auden/docs/AUDEN_CONNECT.md`.

## Interfaz (lo que más voy a auditar)
- La interfaz se porta de la app móvil (Compose en `/home/yahel0506/development/Auden/app` y `/home/yahel0506/development/Auden/sharedUi`): mismos componentes, tipografía, colores, cristal, animaciones, iconos, textos; adaptada al layout de escritorio de BitChord PC (barra lateral, paneles, ventana amplia), no estirada desde el teléfono. Donde Auden Web ya resolvió un componente, parte de él.
- Animaciones: spring equivalente a dampingRatio 1, stiffness ≈ 300 (críticamente amortiguado), como la hoja de la cuenta en el móvil. Nada de rebotes ni tweens lineales.
- Rendimiento: el equipo es un iGPU a 120 Hz; blur grandes y redibujos continuos cuestan. Un solo blur reutilizado, sin animaciones infinitas cuando la ventana no está visible.
- No inventes diseño propio. Si algo del móvil no tiene equivalente en escritorio, dilo en `docs/pc/BLOCK_<n>.md` con la propuesta y yo decido.
- **Capturas**: crea en el bloque 0 un script (`pnpm shots`, p. ej. Playwright contra el build de `app/` con datos de prueba, sin red) que guarde cada pantalla en `shots/<pantalla>-<ancho>x<alto>.png` (ignorado por git), a 1440×900 y 1100×720. Cada bloque añade las pantallas que toca. Es como audito la interfaz.

## Bloques (Terra los refina en el bloque 0)
0. **Arranque e inventario.** El repo ya está clonado. Instalar, compilar y arrancar BitChord PC tal cual (Electron y sitio), script de capturas. Escribir `docs/AUDEN_PC_PLAN.md`: inventario completo de (a) diferencias entre `/home/yahel0506/development/Auden/web` (Auden Web) y `app/` (BitChord v1.11): qué es de Auden y qué es mejora nueva de BitChord, (b) cambios del móvil desde v1.13.1 y lo que la web no tiene, (c) destino en este repo de cada cosa y en qué bloque; y la lista definitiva de bloques. Para aquí y espera mi auditoría del plan.
1. **Rebrand y cimientos**: nombre, iconos y empaquetado de Auden (Electron); `auden/` (db IndexedDB, registro de escuchas, backup `auden-backup-FECHA.json`) traídos de Auden Web.
2. **Auden Connect** idéntico a la web (cliente, sesión, espejo, selector de dispositivo de salida, tests).
3. **Biblioteca local, playlists propias, importación y Spotify.**
4. **Letras** (proveedores, traducción, ajustes por canción, vista de letras del móvil).
5. **Home híbrido, estadísticas y Replay.**
6. **Auden DJ** (lógica y tests de Auden Web, lo nuevo del móvil, voz por el mismo proxy de la web — nunca claves en el binario —, el anillo del DJ).
7. **Reproductor, navegación y ajustes** con el diseño actual del móvil (2.x), cuenta, accent picker.
8. **Descargas/offline, empaquetado (rpm/deb/AppImage), documentación.**

Lista de comprobación para cada bloque antes de parar: typecheck y build pasan; tests verdes; capturas generadas de todo lo que cambió; nada de BitChord visible en lo tocado; sin claves ni secretos; textos en todos los idiomas que ya tenga el recurso (como mínimo en y es); informe del bloque escrito; commit hecho.

## Reglas de consumo (añadidas tras el bloque 0, obligatorias)
El bloque 0 gastó demasiado. Medido en las sesiones: tus esperas (`wait` repetido ~50 veces, cada una reenvía todo tu contexto) sumaron ~4,6 M de tokens, y un solo Luna de larga vida llegó a 9,4 M porque hizo todo el inventario en un único hilo que no paraba de crecer.
- **Esperas:** lanza los Luna y espera **una vez** con el tiempo máximo, no a intervalos cortos. Nada de sondear su estado.
- **Luna cortos y acotados:** una tarea concreta por Luna (unos pocos archivos, un resultado), y se cierra. Si una tarea crece, ciérrala y abre otra nueva con un resumen, en vez de alargar el mismo hilo. Dale las rutas exactas para que no explore.
- **Lectura barata:** `rg`, `git log --stat`/`--oneline`, `sed -n` por rangos; nunca volcar diffs ni archivos enteros grandes al contexto. Los informes de Luna, breves (lo cambiado y lo que falta, sin repetir el código).
- **Solo Luna:** ningún otro rol ni modelo de subagente (nada de `senior_gate`, Astra, Sol ni revisores automáticos). La revisión final la hago yo.
- **Capturas:** regenera solo las pantallas que el bloque tocó; no abras las imágenes tú salvo para comprobar que no salen vacías.
- **Tú (Terra):** no releas archivos que ya revisaste; revisa los diffs de Luna con `git diff --stat` y solo abre los trozos dudosos.
- **Razonamiento de Luna:** `medium` para tareas mecánicas (copiar o portar código casi tal cual desde Auden Web, renombrar, rebrand, textos e i18n, mover archivos, ajustar configuración); `high` para lógica nueva, adaptaciones con decisiones y toda la interfaz. Indícalo al lanzar cada Luna.
- **Memoria y comprobaciones:** el equipo tiene 23 GB de memoria compartidos con otras aplicaciones; como máximo dos Luna activos, y solo uno puede ejecutar tests, builds, Playwright o Electron a la vez. Vitest siempre con `--maxWorkers=2`. Cierra cada servidor, Electron o navegador que abras en cuanto termine su comprobación.

## Decisión del dueño: AutoMix (corrige la decisión 5 de la auditoría del bloque 0)
El motor de AutoMix parte del de BitChord PC, pero Auden móvil lo ha ido corrigiendo y mejorando, y Auden PC debe tener esas mejoras. En el bloque 7a: listar los cambios de Auden al AutoMix (`git log` en `/home/yahel0506/development/Auden` sobre los archivos de automix/crossfade/mezcla de `app/` y `shared/`, y los changelogs 2.2–2.4: límites, reglas, marcador de Automix replanificado solo cuando cambian sus entradas, etc.) y portarlos sobre el motor de `app/src/playback/automix/`, sin perder las mejoras propias de BitChord PC. La descarga opcional del motor (2.2.3) no aplica en PC.
