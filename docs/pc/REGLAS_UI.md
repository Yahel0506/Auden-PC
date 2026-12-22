# Reglas de UI y de trabajo de Auden PC

## Mensajes del dueño (sesión «Auden PC desde BitChord», citados tal cual)

> (2026-12-17 17:48) Te dejo de tarea que con Codex construyas Auden PC, partiendo de la base de BitChord PC, tomando las mejoras de Auden Web respecto a BitChord Web, e implementando todo lo que no se ha implementado de Auden movil en Auden Web. [...] El algoritmo de Connect debe funcionar de manera CALCADA respecto a la versión web.
> [...] Tú, Opus, vas a auditar cada bloque terminado y aprobar funcionamiento e interfaz, más que nada interfaz. GPT tiene muy mal gusto para el diseño, tú no; así que la interfaz debe quedar a tu gusto basado 100% en portar la UI bella de la app móvil a la base ya estéticamente bien hecha de BItChord PC.

> (17:51) Noo, pero BitChord PC actual

> (18:37) AutoMix debe tener las correcciones implementadas en Auden movil. El motor si parte idéntico de BitChord, pero se ha ido mejorando en Auden, y Auden desktop debe tener esas mejoras.

> (20:14) No, sigue tú con agentes sonnet y haiku. [...]

## Reglas de interfaz del encargo (escritas por el orquestador anterior a partir de esas instrucciones; `AUDEN_PC_BRIEF.md`)

- La interfaz se porta de la app móvil (Compose en `/home/yahel0506/development/Auden/app` y `/home/yahel0506/development/Auden/sharedUi`): mismos componentes, tipografía, colores, cristal, animaciones, iconos, textos; adaptada al layout de escritorio de BitChord PC (barra lateral, paneles, ventana amplia), no estirada desde el teléfono. Donde Auden Web ya resolvió un componente, parte de él.
- Animaciones: spring equivalente a dampingRatio 1, stiffness ≈ 300 (críticamente amortiguado), como la hoja de la cuenta en el móvil. Nada de rebotes ni tweens lineales.
- Rendimiento: el equipo es un iGPU a 120 Hz; blur grandes y redibujos continuos cuestan. Un solo blur reutilizado, sin animaciones infinitas cuando la ventana no está visible.
- No inventes diseño propio. Si algo del móvil no tiene equivalente en escritorio, dilo en `docs/pc/BLOCK_<n>.md` con la propuesta y yo decido.
- **Capturas**: crea en el bloque 0 un script (`pnpm shots`, p. ej. Playwright contra el build de `app/` con datos de prueba, sin red) que guarde cada pantalla en `shots/<pantalla>-<ancho>x<alto>.png` (ignorado por git), a 1440×900 y 1100×720. Cada bloque añade las pantallas que toca. Es como audito la interfaz.


## Preferencia del dueño sobre animaciones (memoria del proyecto Auden)

Por defecto spring(dampingRatio 1, stiffness ~300), como la hoja de la cuenta; nada de tweens ni rebotes.
