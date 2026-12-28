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
| Ajustes en las páginas del móvil | Reproducción, Calidad de audio, Auden DJ, Apariencia, Descargas, Modo sin conexión, Tus datos y General e Inicio |
| Carrusel de portadas y portada en reposo al pausar | Como el móvil |
| Textos en español | Lo que quedaba en inglés está en los catálogos |

## Añadido en la 0.2.0 (2026-12-28)

| Función del móvil 2.5.0 y 2.5.1 | En el PC |
|---|---|
| Fondos del reproductor: Mesh Gradient, difuminado y continuación de la portada | Los tres, estáticos o animados. No está el reactivo al audio |
| Interruptores, barras y selectores de cristal; menús elásticos; apertura real del reproductor | Iguales, con el ratón en lugar del dedo |
| Letra Inter y selector de fuentes | Sin «Clásica» (SF Pro), por su licencia |
| Rewind (antes Replay) y su pantalla sin datos | Igual |
| Imágenes y menús para compartir | Guardar y Copiar en lugar del menú del sistema |
| Proveedor de letras favorito por canción | Igual |
| Caja de calidad | Solo la calidad; desde ella se llega a la ruta de audio |
| Canvas y portadas animadas sin conexión | Se eligen por separado |
| Transición de AutoMix elegida a mano | Igual, en la mezcla en curso y en Ajustes › Reproducción |
| Cuenta e integraciones | Perfil que se edita en su tarjeta y una página por servicio |
| YouTube Music: sincronizar lo que escuchas | Igual, también lo que se oyó sin conexión |
| Connect: barra, origen y reproducción automática | [CONNECT_NOW.md](../CONNECT_NOW.md) |
| Connect: red de dispositivos | [CONNECT_NETWORK.md](../CONNECT_NETWORK.md) |
| Filas en Chromecast | No aplica: el PC no transmite a Chromecast |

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

Sin «En este dispositivo». Las canciones locales van en Descargas, con filtro, como en el móvil. Estado: hecho.

«Canciones» y «Hecho para ti» (las canciones y las mezclas de la cuenta de YouTube Music): descartadas por Angel. YouTube Music deja de ser la fuente principal; no necesitan otro acceso. La sección «Hecho para ti» del DJ y los destacados de Inicio son otra cosa y se quedan.

### Liquid Glass (pedido por Angel, 2026-12-22)

Sutil: gran parte de la interfaz lleva solo la estética, sin refracción real.
Donde va, el efecto es exactamente el de Android, con los mismos parámetros (Angel, 16:54). No se rebaja nada por rendimiento
sin que él lo decida; se compara contra una referencia con recortes ampliados y el visto bueno final es suyo.

| Pieza | Qué lleva | Estado |
|---|---|---|
| A. Barra del reproductor | Liquid glass completo, con refracción | Hecho y comparado con el teléfono. Única diferencia conocida: el desenfoque de 0,2 dp del borde, que CSS no permite junto con la mezcla Plus; el brillo se apaga un píxel antes |
| B. Menús flotantes | Estética y desenfoque de fondo, sin refracción | Hecho y visto en claro y oscuro sobre fondos de color; en una ventana baja suben y se ven enteros |
| C. Barra lateral | Despegada de los bordes, esquinas redondeadas, semitransparente según el control de opacidad, con el borde del cristal. En pantallas como la del DJ toda la app se tiñe y se nota a través de ella | Hecho y visto en claro, oscuro y sólido |
| D. Selector de la barra lateral | Efecto de gota del navbar del móvil al cambiar de sección, con su propio lente | Hecho; misma secuencia que en el video del teléfono |

### Pantalla por pantalla (2026-12-22, noche)

Capturas a 1440×900 y 1100×720 comparadas con el código del móvil. «Sin probar» se dice en cada fila.

| Pantalla | Diferencia con el móvil | Estado |
|---|---|---|
| Inicio: estados de ánimo | Faltaba el estante | Hecho y visto: 28 cuadros con su dibujo y color; ponen la emisora del ánimo |
| Inicio: lo mejor para ti | Tarjetas cuadradas | Hecho y visto: verticales, con la portada entera y botón de reproducir |
| Inicio vacío | Sin salida | Hecho, con test |
| Buscar | Los filtros solo cribaban lo ya cargado | Hecho y visto: cada filtro pide su lista completa; búsquedas recientes; flechas y Escape |
| Recientes | No guardaban mixes de canción ni sesiones del DJ | Hecho, con tests |
| Géneros | Lista | Hecho y visto: cuadrícula. Los artistas sin etiqueta reciben género para los mixes (sin probar contra la red) |
| Artistas, Álbumes | Sin orden ni aviso si falla la cuenta | Hecho, con test |
| Descargas | Sin carpeta de destino, estructura, desglose ni limpieza | Hecho; selector de carpeta real y disco desconectado, sin probar |
| Descargas: pestañas y cuadrícula, carpetas separadas | Siempre visibles | Hecho: dos interruptores en Apariencia, apagados de inicio como en el móvil |
| Playlists | No se podía descargar una entera | Hecho y visto en las tres (propias, YouTube Music, Spotify); las de la biblioteca se mantienen al día. Descarga real, sin probar |
| Playlist propia | Cabecera distinta a las demás | Hecho y visto |
| Editor de portada | El recorte escondía lo que quedaba fuera; sin teclado | Hecho y visto |
| Filas de canciones | Sin flechas | Hecho: arriba, abajo y Entrar |
| Artista | La foto terminaba junto a la barra lateral | Hecho y visto en claro y oscuro: pasa por debajo, a la misma altura que antes |
| Reproductor completo | Sin Me gusta junto al título; tamaños de texto | Hecho y visto |
| Letras | Todas las líneas apagadas igual | Hecho: se atenúan por distancia con los valores del móvil; sin captura |
| Escape en el reproductor | Cerraba todo | Hecho, con test: primero el panel, luego el reproductor |
| Replay | No se compartía una tarjeta de la historia; colores fijos | Hecho y visto: comparte su tarjeta, toma los colores de la portada y guarda el periodo como playlist |
| Ajustes › General | Sin idioma ni reducir animación | Hecho y visto: 18 idiomas. Fuera de es y en, casi todo Ajustes cae al inglés |
| Ajustes › Inicio | No existía | Hecho y visto |
| Ajustes › Apariencia | Faltaban portada a sangre, videos cuadrados, fuente | Hecho y visto. La fuente Clásica usa SF Pro: ver Pendiente |
| Ajustes › Audio | Faltaban normalización, ecualizador, saltar silencios, no repetir sugerencias, alineación de versiones, rendimiento de AutoMix | Hecho, con los valores del móvil. Saltar silencios acelera a 4× en vez de recortar; el rendimiento es una pausa entre análisis. Sin probar a oído |
| Transferir música | No existía la página | Hecho y visto: nada se escribe en una cuenta antes de confirmar. Solo con datos simulados |
| Modo sin conexión | Faltaban letras y recomendaciones | Hecho |
| Cuenta | El texto del nombre no hablaba de la sala de Connect; borde del campo cortado | Hecho y visto |

## No aplicable al PC

| Función | Motivo |
|---|---|
| Android Auto, Cast, Bluetooth, DAC, códecs, vibración | Integraciones de Android (decisión del dueño) |
| AutoMix como descarga opcional | El motor viene con la app de escritorio |
| Alto rendimiento y frecuencia de refresco | Modos de pantalla de Android |
| Normalización desactivada en el altavoz | Depende del altavoz del teléfono |
| Transferir desde Apple Music y Tidal | El PC no tiene inicio de sesión para ellos; la página lo dice |
| Transferir álbumes de Spotify y artistas seguidos | La extensión no da las canciones de esos álbumes y el PC no tiene lista de artistas seguidos |
| Arrastrar la gota con el dedo | Gesto táctil; con el ratón responde al pulsar y al soltar |
| Editor visual del reproductor | Sus opciones son de pantalla de teléfono (tirador, barra de estado, mini letras, datos móviles, pantalla encendida). Las que sí existen en PC (tema de fondo, arte animado, letras, swipe) están en Ajustes |

## Pendiente

| Función | Motivo |
|---|---|
| Fuente Clásica | Es SF Pro Display; copiarla al PC depende de su licencia (decisión del dueño). Hay la de Auden y la del sistema |
| Intérprete de peticiones con modelo | El cliente está hecho (`VITE_DJ_INTERPRETER_URL`), pero el servicio actual exige un secreto que no puede ir en el binario: falta un proxy que firme en el servidor (repo de Auden) |
| Plan del intérprete completo (varios artistas, canciones por nombre, exclusiones) | El planificador compartido con la web no tiene esos campos |
| Google Drive, Last.fm/ListenBrainz | Opcionales; decisión del dueño |
| `.deb` y `.rpm` en esta máquina | Falta `libxcrypt-compat`; CI no ejecutado (sin push) |
| Traducciones | Textos nuevos solo en es y en; los otros 16 idiomas caen al inglés |

## Limitación que afecta a usar el DJ

La voz del DJ **no funcionará en el escritorio** hasta que el proxy de voz del repo de Auden admita el origen de escritorio y se configure `VITE_DJ_VOICE_URL`. Lo mismo la descarga de la voz sin internet, que usa ese proxy. Mientras tanto las frases se muestran en pantalla.

## Sin probar a mano

Audio real (AutoMix, DJ con voz, Cast no aplica), Auden Connect entre dos dispositivos, gesto de trackpad, transferencias y descargas reales, selector de carpeta, copia de seguridad del PC restaurada en el teléfono, menú de playlists fijadas, detección sin conexión con la red real cortada y el AppImage arrancado.

### Cierre (2026-12-22)

| Pantalla | Diferencia con el móvil | Estado |
|---|---|---|
| Me gusta sin cuenta | No existían en archivos, descargas, addons ni sin sesión | Hecho: playlist «Canciones que te gustan», nada se envía a una cuenta |
| Me gusta en la copia de seguridad | Los del teléfono no entraban ni volvían | Hecho en los dos sentidos, con tests del formato de Kotlin. Sin probar con un teléfono real |
| Me gusta de la cuenta al iniciar sesión | El móvil los copió una vez al dispositivo (`AccountLikesMigration`) | No aplicable: en el PC los de YouTube Music siguen en la cuenta y se leen de ella |
| Orden de las playlists | «Canciones que te gustan» iba por fecha | Hecho: siempre primera, como en el móvil |
| Clic derecho en canciones | Solo la cola | Hecho en todas las filas con «•••», en el puntero. Con el ratón, visto solo en un álbum |
| Foco al cerrar los proveedores de letras | Se perdía | Hecho, con tests |
| Tamaños del transporte | Botones menores que en el móvil | No aplicable: densidad de escritorio |

Comprobado al cerrar: suite completa (shared 34, desktop 42, app 1770), tipos de todo el workspace, compilación de todos los
paquetes y de la app de escritorio (`VITE_PARTY_SERVER_URL=http://127.0.0.1:9`), y arranque de la app compilada con un perfil nuevo.
