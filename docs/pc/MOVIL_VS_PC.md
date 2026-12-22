# Auden móvil frente a Auden PC (cierre de 2026-12-22)

«Hecho» significa portado y con tipos, tests y compilación. No quiere decir probado a mano con audio real: eso se indica aparte.

## Hecho

| Función del móvil | En el PC |
|---|---|
| Auden DJ: sets, voz, anillo, pantalla mientras habla | Igual; peticiones desde la página del DJ (álbum, playlist, descubrimientos) |
| Página del DJ con estantes, sets recientes y guardados | `/dj`, filas horizontales y menú contextual |
| Cola: secciones, historial, modos, deshacer al quitar y vaciar | Columna «Up Next»; arrastrar, teclado (Alt+flechas, Supr) y menú contextual |
| Guardar la cola o un set del DJ como playlist | Menú «…» de la cola |
| AutoPlay con chips de ánimo y género | En la sección AutoPlay de la cola |
| AutoMix, incluido `21a3051d` (letras + máscara de voz; sigue sonando hasta que entra una voz) | Motor loop mix |
| Cuenta de Auden: nombre, foto, transferir, estadísticas, Escuchar juntos, versión | Panel anclado a la barra lateral |
| Configuración inicial | Tres pasos a ventana completa |
| Modo sin conexión automático y manual, streaming opcional en manual | Aviso, interruptor en la cuenta y opción en Descargas |
| Compartir letra como tarjeta | Diálogo con vista previa; guardar PNG o copiar |
| Playlists fijadas (máximo 6) | Clic derecho en la barra lateral |
| Inicio, Replay y resumen del año | Bloque 5 |
| Biblioteca local, playlists propias, transferencias | Bloque 3 |
| Letras con variantes, ajuste de tiempo, búsqueda por lotes | Bloque 4 |
| Auden Connect | Bloque 2 |
| Color de acento, swipe de portada | Bloques 7a/7b |
| Vídeo para historias al compartir letra | 1080×1920, cada verso se ilumina al cantarse; MP4 (o WebM) con el fragmento de la canción, leído aparte sin tocar lo que suena. Sin audio solo si no se puede leer. El audio puede salir en Opus: si alguna red no lo acepta, faltaría AAC |
| DJ sin conexión | Se descargan unas frases (Ajustes › Auden DJ) y suenan cuando la voz no responde; nombres en otros alfabetos se leen en latino (MusicBrainz) |
| Los 16 ánimos del DJ | Palabras, nombres y hora como en el móvil |
| Ajustes con ilustraciones; cristal o sólido y opacidad | Apariencia y Reproducción |
| Ajustes en las páginas del móvil | Reproducción, Calidad de audio, Auden DJ, Apariencia, Descargas, Modo sin conexión, Tus datos y General. Sin página Inicio: el PC no tiene ajustes de Inicio |
| Carrusel de portadas y portada en reposo al pausar | Como el móvil |
| Textos en español | Lo que quedaba en inglés está en los catálogos |

## Revisión de la interfaz (2026-12-22, tarde)

«Visto» quiere decir que la captura se abrió y se comparó; lo demás se dice.

| Pantalla | Diferencia con el móvil | Estado |
|---|---|---|
| DJ: Iniciar un set | Era una fila de portadas sobre gris | Hecho y visto: tarjeta «Para ti» de 240 px con las portadas en columnas, velo, anillo de 150; chips con el color del ánimo en varias líneas (solo los ánimos con música suficiente, como en el móvil); campo para pedirle algo |
| DJ: Hecho para ti, Volver a escuchar, Descubrir, Según el momento, Explora | Todas iguales | Hecho: cada una con su forma. El brillo del ánimo es fijo, no late (iGPU). En ventana ancha las tarjetas crecen y las filas van en dos columnas |
| DJ: malla | Fondo gris | Hecho y visto: malla animada, quieta con la ventana oculta o el reproductor encima |
| Aviso de la extensión y de sin conexión | Dos líneas; tapaba el final de Inicio y Ajustes | Hecho y visto: una línea, y su altura medida se suma al relleno |
| Portada sin imagen | Hueco plano; una letra en el Replay del año | Hecho y visto: onda sobre degradado. Las letras de las capturas eran de los datos de prueba |
| Compartir letra | Texto blanco ilegible sobre portadas claras | Hecho y visto (imagen y un fotograma del vídeo): velo de 0,58; 4 px entre líneas; las líneas saltadas se marcan «(...)», como el móvil |
| Letras: sin letra | El texto remitía a una lista que no se ve | Hecho |
| Modo sólido | Menús, buscador y cabeceras quedaban translúcidos y sin desenfoque | Hecho; visto en oscuro (Ajustes, cuenta, menú) |
| Buscar | Tipos, títulos y categorías en inglés | Hecho y visto, con y sin resultados |
| Errores de carga | Mensaje crudo en inglés | Hecho: frase traducida y el detalle pequeño |
| Playlist, álbum | Orden sin flecha de dirección | Hecho y visto: menú con flecha siempre visible (móvil 8b2a3899) |
| Ajustes › Discord | Todo en una tarjeta; estados en inglés | Hecho y visto: Cuenta, Presencia, Personalizar la tarjeta y Botones, como el móvil |
| Ajustes, Descargas, Addons, Extensión, Escuchar juntos | Estados y explicaciones en inglés | Hecho; vistas Discord y la portada de Ajustes |
| Cuenta | El tabulador se salía del panel | Hecho: el foco se queda dentro y Escape cierra |
| Replay semana y mes | Faltaban «Tus logros» y compartir | Hecho y visto: tres anillos; póster con guardar y copiar |

### Barra lateral (definida por Angel, 2026-12-22)

Arriba: Buscar, Inicio, Novedades y Replay.

1. **Fijados**: oculta si no hay; máximo 6.
2. **Recientes**: muestra 6; el resto se despliega ahí mismo con «Mostrar más...».
3. **Biblioteca**: Descargas, Artistas, Álbumes, Géneros, Carpetas, en ese orden; cada una abre su sección.
4. **Playlists**: máximo 5 y «Mostrar más».

Sin «En este dispositivo». Las canciones locales van en Descargas, con filtro, como en el móvil. Estado: en curso.

«Canciones» y «Hecho para ti» (las canciones y las mezclas de la cuenta de YouTube Music): descartadas por Angel. YouTube Music deja de ser la fuente principal; no necesitan otro acceso. La sección «Hecho para ti» del DJ y los destacados de Inicio son otra cosa y se quedan.

### Liquid Glass (pedido por Angel, 2026-12-22)

Sutil: gran parte de la interfaz lleva solo la estética, sin refracción real.
Donde va, el efecto es exactamente el de Android, con los mismos parámetros (Angel, 16:54). No se rebaja nada por rendimiento
sin que él lo decida; se compara contra una referencia con recortes ampliados y el visto bueno final es suyo.

| Pieza | Qué lleva | Estado |
|---|---|---|
| A. Barra del reproductor | Liquid glass completo, con refracción | En curso |
| B. Menús flotantes | Estética y desenfoque de fondo, sin refracción | En curso |
| C. Barra lateral | Despegada de los bordes, esquinas redondeadas, semitransparente según el control de opacidad, con el borde del cristal. En pantallas como la del DJ toda la app se tiñe y se nota a través de ella | En curso |
| D. Selector de la barra lateral | Efecto de gota del navbar del móvil al cambiar de sección, con su propio lente | En curso |

### Falta (reparto para la siguiente tanda de agentes)

Cada agente toca solo sus archivos y compara con el código del móvil que se cita (`~/development/Auden/app/src/main/java/com/music/bitchord/ui/`).

1. **Ajustes, cuenta, Replay y Connect** (`pages/*Settings*`, `auden/profile`, `auden/replay`, `auden/connect`): comparación pantalla por pantalla con el móvil, que no se ha hecho; Connect contra Auden Web (su lógica ya se comparó: solo cambian plataforma, nombre y adaptador del reproductor; falta el selector de dispositivo). Teclado, foco, estados vacíos, de carga y de error.
2. **Reproductor, cola y letras** (`shell/FullScreenPlayer`, `UpNext`, `Lyrics*`, `PlayerBar`, `Lcd`): comparación línea a línea de tamaños, controles y menús; estados de letra cargando y con error, y cola vacía; foco, Escape y flechas; `Lcd` sin portada.
3. **Inicio, Buscar y Biblioteca** (`auden/home`, `auden/library`, `pages/`): «En este dispositivo» no muestra control de orden y el móvil sí (8b2a3899); estado vacío de Inicio con el botón de transferir; teclado.
4. **Tema claro y sólido**: abrir lo que falta en claro, a los dos tamaños.
5. **Cierre**: suite completa, tipos y compilación.

## No aplicable al PC

| Función | Motivo |
|---|---|
| Android Auto, Cast, Bluetooth, DAC, códecs, vibración | Integraciones de Android (decisión del dueño) |
| AutoMix como descarga opcional | El motor viene con la app de escritorio |
| Editor visual del reproductor | Sus opciones son de pantalla de teléfono (tirador, barra de estado, mini letras, datos móviles, pantalla encendida). Las que sí existen en PC (tema de fondo, arte animado, letras, swipe) están en Ajustes |

## Pendiente

| Función | Motivo |
|---|---|
| Intérprete de peticiones con modelo | El cliente está hecho (`VITE_DJ_INTERPRETER_URL`), pero el servicio actual exige un secreto que no puede ir en el binario: falta un proxy que firme en el servidor (repo de Auden) |
| Plan del intérprete completo (varios artistas, canciones por nombre, exclusiones) | El planificador compartido con la web no tiene esos campos |
| Google Drive, Last.fm/ListenBrainz | Opcionales; decisión del dueño |
| `.deb` y `.rpm` en esta máquina | Falta `libxcrypt-compat`; CI no ejecutado (sin push) |
| Traducciones | Textos nuevos solo en es y en; los otros 16 idiomas caen al inglés |

## Limitación que afecta a usar el DJ

La voz del DJ **no funcionará en el escritorio** hasta que el proxy de voz del repo de Auden admita el origen de escritorio y se configure `VITE_DJ_VOICE_URL`. Lo mismo la descarga de la voz sin internet, que usa ese proxy. Mientras tanto las frases se muestran en pantalla.

## Sin probar a mano

Audio real (AutoMix, DJ con voz, Cast no aplica), Auden Connect entre dos dispositivos, gesto de trackpad, menú de playlists fijadas, detección sin conexión con la red real cortada y el AppImage arrancado.
