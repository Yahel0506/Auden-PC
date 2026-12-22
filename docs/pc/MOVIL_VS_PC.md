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

## No aplicable al PC

| Función | Motivo |
|---|---|
| Android Auto, Cast, Bluetooth, DAC, códecs, vibración | Integraciones de Android (decisión del dueño) |
| AutoMix como descarga opcional | El motor viene con la app de escritorio |
| Editor visual del reproductor | Sus opciones son de pantalla de teléfono (tirador, barra de estado, mini letras, datos móviles, pantalla encendida). Las que sí existen en PC (tema de fondo, arte animado, letras, swipe) están en Ajustes |

## Pendiente

| Función | Motivo |
|---|---|
| Vídeo para historias al compartir letra | El móvil lo codifica con APIs de Android; en PC hace falta otro codificador |
| DJ sin conexión con voz descargada y búsqueda de nombres sin red | No portado. Sin conexión el DJ arma sets con lo descargado y los archivos, y muestra las frases sin voz |
| Intérprete de peticiones con modelo y voz configurable | Necesita decidir el servicio y dónde vive la clave (nunca en el binario) |
| Ánimos del DJ: el móvil tiene 16, el PC 4 | El planificador compartido con la web solo define 4 |
| Reorganización de Ajustes con ilustraciones | No portado |
| Opción vidrio/sólido y opacidad | No portado |
| Carrusel de portada al cambiar de canción | No comprobado contra el móvil |
| Google Drive, Last.fm/ListenBrainz | Opcionales; decisión del dueño |
| `.deb` y `.rpm` en esta máquina | Falta `libxcrypt-compat`; CI no ejecutado (sin push) |
| Traducciones | Textos nuevos solo en es y en; los otros 16 idiomas caen al inglés |

## Limitación que afecta a usar el DJ

La voz del DJ **no funcionará en el escritorio** hasta que el proxy de voz del repo de Auden admita el origen de escritorio y se configure `VITE_DJ_VOICE_URL`. Mientras tanto las frases se muestran en pantalla.

## Sin probar a mano

Audio real (AutoMix, DJ con voz, Cast no aplica), Auden Connect entre dos dispositivos, gesto de trackpad, menú de playlists fijadas, detección sin conexión con la red real cortada y el AppImage arrancado.
