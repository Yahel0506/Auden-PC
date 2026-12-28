# Auden Connect por vínculo: protocolo

Contrato entre Auden Desktop y Auden móvil (puntos 34, 35 y 37 de la v2.5.0). Desde Desktop 0.2.0 y móvil 2.5.1 los
dispositivos forman una red de iguales: lo que cambia está en [CONNECT_NETWORK.md](CONNECT_NETWORK.md), que manda sobre
este documento, y lo que viaja junto al estado de reproducción, en [CONNECT_NOW.md](CONNECT_NOW.md). Antes de eso, un
teléfono podía tener varios equipos vinculados y un equipo, un solo teléfono. Ninguna cuenta interviene. Implementación de referencia del lado del
equipo: `app/src/auden/connect/link/`. Si algo de aquí cambia, cambia en los dos.

## 1. El servidor: un mensaje nuevo, `data`

Las salas siguen igual (`/ws/<32 hex>`, `hello`, `welcome`, `devices`, máximo 8 dispositivos). Se añade:

- Cliente → servidor: `{"type":"data","to":"<deviceId>","data":"<texto>"}`
- Servidor → destinatario: `{"type":"data","serverMs":<n>,"from":"<deviceId>","data":"<texto>"}`

`data` mide como mucho 65 536 caracteres y puede ir vacío. El servidor no lo lee ni lo guarda. Si `to` no está en línea
responde `{"type":"error","code":"unknown_device"}`. Un dispositivo puede escribirse a sí mismo: así el equipo comprueba
que el servidor ya lo admite; uno antiguo responde `bad_message`.

El cambio está en `shared/src/auden-connect/{protocol,room}.ts` de Auden-PC (con pruebas en `room.test.ts`). Hay que
llevarlo a `web/shared/src/connect` de Auden y **desplegar el servidor**. Hasta entonces no se puede vincular.

## 2. Lo que se dicen: sellado

Todo lo que va en `data` es un mensaje JSON con un campo `k`, así:

1. JSON en UTF-8 → gzip.
2. AES-256-GCM con la clave del canal; iv aleatorio de 12 bytes; etiqueta de 16 bytes al final del cifrado.
3. `iv + cifrado + etiqueta` → base64 normal (con `=`).
4. Se parte en trozos de hasta 65 472 caracteres. Cada `data` es `<id>.<i>.<n>.<trozo>`: `id` son 8 hex aleatorios por
   mensaje, `i` va de 0 a n-1, `n` es el total (máximo 1500).

Los trozos de un mensaje van seguidos y en orden, sin mezclarse con los de otro. Un trozo `0` descarta lo que quedara a
medias. Lo que no se descifra o tiene un `k` desconocido se ignora.

## 3. Vincular

El equipo muestra un código de 8 caracteres del alfabeto `0123456789ABCDEFGHJKMNPQRSTVWXYZ` y un QR con
`auden://link/<CÓDIGO>`. Sirve una vez y dura 10 minutos.

El teléfono lee el QR con su cámara (o abre ese enlace desde cualquier otra) o deja escribir el código: quitar espacios
y guiones, mayúsculas, `O`→`0`, `I` y `L`→`1`. Después:

1. `PBKDF2-HMAC-SHA256(código en ASCII, sal "auden-connect:pair", 200 000 iteraciones, 48 bytes)`. Los 16 primeros, en
   hex, son la sala; los 32 siguientes, la clave.
2. Entra en esa sala con su `hello` normal. Si en el `welcome` no hay ningún otro dispositivo en línea, el código no
   vale o caducó.
3. Crea el secreto de este vínculo (32 bytes aleatorios, 64 hex en minúscula) y envía al equipo:
   `{"k":"pair","key":"<64 hex>","room":"<sala de reproducción, 32 hex>","device":{"id":"<su deviceId>","name":"<nombre>"}}`
   `device.id` tiene que ser el mismo `deviceId` del `hello`, también más adelante.
4. El equipo responde `{"k":"paired","device":{"id":"…","name":"…"}}`. El teléfono guarda el vínculo
   `{secreto, id y nombre del equipo}`, sale de la sala y abre el canal del vínculo. Sin respuesta en unos 15 s: error.

Valores para comprobar la implementación:

- código `ABCD2345` → sala `e2b59bf8023cc9e5d8b1f7029dc1ba20`
- secreto `ab` repetido 32 veces → sala del vínculo `a197b7445da658dd995c80578507d595`

## 4. Las dos salas

- **Canal del vínculo**, una por equipo vinculado. Sala: `sha256("auden-connect:link:" + secreto)` en hex, 32 primeros
  caracteres. Clave: `sha256("auden-connect:key:" + secreto)`, 32 bytes. Solo lleva `data`; ahí no se reproduce nada.
- **Sala de reproducción**, una sola por teléfono: 32 hex aleatorios que el teléfono crea una vez y comparte con todos
  sus equipos. Es el Connect de siempre (`claim`, `state`, `command`, `transfer`…), sin cambios.

El teléfono está en su sala de reproducción y en un canal por vínculo. **No entra en ninguna sala derivada de una
cuenta, de Spotify, del nombre o de la red.** Las salas admiten 8 dispositivos: como mucho 7 equipos vinculados.

## 5. En el canal del vínculo

Cada vez que el otro aparece en línea (en `welcome` o `devices`), los dos envían:

`{"k":"hi","v":2,"name":"<nombre>","sync":true|false,"room":"<sala de reproducción>"}` (`room`, solo el teléfono)

`sync` es el interruptor «Sincronizar biblioteca», encendido de fábrica; al cambiarlo se vuelve a enviar `hi`. Solo se
sincroniza si los dos lo tienen encendido **y los dos dicen `v: 2`**. Con otra `v` (o sin ella) no se envía ni se aplica
ningún `digest`, `index`, `put` ni `ack`: el formato de antes desharía nombres, fijadas y orden. Vincular, reproducir,
desvincular y configurar desde el teléfono funcionan igual con cualquier `v`.

**Desvincular**: `{"k":"unlink"}`. Quien lo recibe borra el vínculo; la música de cada uno se queda. Si el otro no está
en línea, simplemente deja de encontrarlo. Al quitar un equipo, el teléfono crea otra sala de reproducción y se la dice
a los demás con un `hi` nuevo: así el que se fue no puede seguir en ella.

**Configurar desde el teléfono**: el equipo pide `{"k":"setup.get"}`. El teléfono responde
`{"k":"setup","file":<el JSON de su copia de seguridad, como objeto>}`, o `{"k":"setup.no"}` si no puede. Es el mismo
archivo que exporta en Ajustes. El equipo lo restaura entero y termina el Onboarding. Tras 60 s sin recibir nada, ofrece
reintentar. Mientras tanto no sincroniza; al acabar envía su `digest`.

## 6. Sincronizar

La biblioteca son registros en cinco colecciones. Cada registro tiene una versión `(t, d)`: `t`, los milisegundos en que
cambió **según el reloj del servidor** (el propio corregido con el `serverMs` del `welcome`); `d`, el `deviceId` de quien
lo cambió. Gana la `t` mayor y, si empatan, la `d` mayor comparada como texto. Un cambio usa `max(ahora, t anterior + 1)`.
Un registro borrado sigue existiendo con valor `null`.

| colección | id | valor |
| --- | --- | --- |
| `list` | id de la lista en el teléfono; `liked` para Me gusta | `{title, createdAt, sourceId, kind}`: que la lista existe |
| `detail` | `<id de lista>\n<dato>` | un dato de la lista: `title`, `pinned`, `cover`, `note` u `order` |
| `item` | `<id de lista>\n<clave de canción>` | `{song, addedAt}` |
| `artist` | id del artista | `{name, thumb, originService, originId, addedAt}` |
| `play` | `<deviceId>\|<AAAA-MM>` | lo oído **en ese dispositivo** ese mes, con el formato de `listening` de la copia |

- `song`: `{videoId, spotifyId, isrc, title, artist, artistId, album, albumId, thumbnailUrl, durationMs, isVideo}`; lo
  que no se sabe, `null`.
- Clave de canción: `v:<videoId>`; si no hay, `s:<spotifyId>`. Una que solo es un archivo del dispositivo no se envía.
- El `title` de `list` solo sirve para crearla; su nombre es el `detail` `title`, y cambiarlo no cambia el registro `list`.
- Valores de `detail`: `title`, texto; `pinned`, `true`; `cover`, URL; `note`, texto; `order`, array de claves. Uno que
  está como en una lista nueva (sin fijar, sin portada web, sin nota) no tiene registro; si lo tenía, pasa a `null`.
  `title` y `order` existen siempre, salvo el `title` de `liked`.
- `order`: las claves de la lista en orden, sin repetir. Una canción que está en la lista y no en `order` va al final por
  `addedAt`; en Me gusta, al principio, la más nueva primero. Los archivos locales se quedan tras la que tenían delante.
- `pinned`: la única fuente es la lista de fijadas de la interfaz, no la fila de la lista. `liked` también se puede fijar.
  Quitar la marca es `null`. Fijar o desfijar se envía como cualquier otro cambio. El orden de las fijadas no viaja: una que
  llega se pone al final. Las fijadas que no son listas de la biblioteca no se tocan ni se envían.
- **Si llega una fijada y ya hay 6**, no se quita otra ni se envía `null`: el registro se guarda y se sigue contando como
  `true`, recordando que aquí no cupo. No se fija sola al quedar sitio. Si se fija a mano, pasa a ser una normal.
- Al borrar una lista se quita de las fijadas.
- `kind`: `PLAYLIST` o `ALBUM`. Los álbumes guardados son listas.
- `liked` no tiene `detail` `title`, y el de su `list` se ignora: cada app usa el suyo.
- `cover`, `thumbnailUrl`, `thumb` y `art`: solo `http(s)`; si no, `null`. Al recibir `null` se conserva la portada
  hecha en el dispositivo.
- Los datos de una canción que ya está no cuentan como cambio: solo que entre o salga de la lista.

### Mensajes

- `{"k":"digest","c":{"list":"<hex>","detail":"<hex>","item":"<hex>","artist":"<hex>","play":"<hex>"}}`. Cada hex es el sha256 de las líneas
  `id|t|d` de todos sus registros, borrados incluidos, ordenadas y unidas con el carácter U+0000. El orden es por
  unidades UTF-16 (el de `String` en Kotlin y JavaScript).
- `{"k":"index","c":"<colección>","r":[[id,t,d],…]}`, con `"re":true` si contesta a otro índice.
- `{"k":"put","c":"<colección>","r":[[id,t,d,valor|null],…]}`, hasta unos 400 registros (4 en `play`).
- `{"k":"ack","c":"<colección>","r":[[id,t,d],…]}`: contesta a cada `put`, menos a los de `play`, con las versiones
  recibidas. No se incluyen las de `item` y `detail` que se ignoran por ser de una lista borrada aquí.

### Cuándo

0. Mientras haya vínculo, cada cambio se apunta con la hora en que se hizo, no con la de reconectar: también sin conexión,
   con Connect apagado o con «Sincronizar biblioteca» apagado.
1. Al llegar `hi`, con `sync` en los dos: cada uno envía su `digest`.
2. Al recibir un `digest`: las colecciones iguales quedan confirmadas (ver «sin confirmar»). Por cada colección distinta, en el orden de la tabla, se envía el `index` propio.
3. Al recibir un `index`: confirma los registros con la misma `t` y `d`. Si trae algo más nuevo o que aquí falta y no es `re`, se contesta con el `index` propio con
   `re:true`. Después se envía en `put` lo que aquí sea más nuevo o allí falte.
4. Al recibir un `put`: se aplica solo lo más nuevo, y se guarda **la versión recibida**, no una nueva. No se reenvía al
   mismo equipo; el teléfono sí lo pasa a sus otros equipos en línea. Se contesta `ack` **antes** de enviar nada más.
5. Con los dos conectados, cada cambio se envía en `put` a los pocos segundos. `play`, cada unos 5 minutos.

El orden es siempre el de la tabla: `list`, `detail`, `item`, `artist`, `play`.

### Reglas que evitan perder o duplicar datos

- **La primera vez no hay borrados.** Los registros nacen con `t = 1` en el equipo y `t = 2` en el teléfono: se suman las
  dos bibliotecas y, si algo coincide, vale lo del teléfono.
- **Un borrado de antes del vínculo no borra nada.** Lo que ya estaba al vincular se marca como nuevo hasta que el
  otro lo confirma. Si llega un borrado para algo marcado, no se aplica: se conserva con `t = t del borrado + 1` y se envía.
- **Sin confirmar.** Un registro cambiado aquí queda marcado hasta que el otro confirma esa versión exacta (`ack`,
  `index` con la misma versión o `digest` igual). Haberlo enviado no basta. El teléfono lleva la marca por cada equipo, y
  lo que le llega de uno queda sin confirmar para los demás.
- **Borrar una lista** es un solo registro: `list` a `null`. Quien la borra **olvida** sus `item` y `detail`, sin
  marcarlos como borrados, e ignora los que le lleguen mientras siga borrada.
- **Una lista borrada en un lado y cambiada en el otro se conserva entera.** Al llegar un `list` `null` más nuevo, si aquí
  hay algo de esa lista sin confirmar (el propio `list`, un `item` presente o un `detail` con valor, menos `order`), no se
  borra: `list` queda con `t = t del borrado + 1` y el `d` propio, sin confirmar, y se envían su `list` y **todos** sus
  `detail` e `item`, en ese orden. Si no hay nada sin confirmar, se borra y se olvidan sus `item` y `detail`. Quitar
  canciones o reordenar no salva una lista borrada.
- **Una lista recién recibida** tiene un nombre y un orden provisionales hasta que llegan sus `detail`: no son cambios
  propios. Se apuntan con `t = 0` y `d = ""`.
- Lo que un dispositivo no puede guardar se recuerda con su versión, pero nunca se convierte en un borrado.
- **Escuchas:** cada dispositivo escribe solo su propio `play`. Su total es lo propio más lo recibido; al llegar una
  versión nueva del `play` de otro, se resta la anterior y se suma la nueva. Hay que guardar la última recibida de cada
  uno, también después de desvincular, o se contaría dos veces.
- Tras configurar un equipo, las escuchas de la copia ya cuentan como `play` del teléfono. Por eso el teléfono debe
  publicar como suyo todo lo que envió en `listening`, salvo lo que ya conozca como de otro dispositivo.
- Restaurar una copia con un vínculo activo cambia lo que hay, pero lo que la copia no nombra no se borra en el otro.
- El secreto y los vínculos no van en la copia de seguridad.

## 7. Qué hace Auden Desktop

- **Onboarding**, primer paso: «Configurar desde tu teléfono». Muestra el QR y el código, recibe la copia, la restaura y
  entra directo en la app con el perfil, los ajustes y la biblioteca del teléfono.
- **Salida de audio**: los dispositivos de la red que están ahí, con el nombre que les da la red, y «Administrar
  dispositivos»; sin ninguno, «Agregar un dispositivo».
- **Ajustes › Reproducción › Dispositivos** (y el mismo cuadro desde la salida de audio): este dispositivo primero, los
  demás con su tipo y si están conectados. Cada fila se abre para cambiar el nombre, quitarlo o salir. «Agregar un
  dispositivo» muestra un código y deja escribir el de otro. «Sincronizar biblioteca», como antes.
- Vincular enciende «Reproducir en mis otros dispositivos». Apagarlo corta las dos salas, y la sincronización con ellas;
  el vínculo se conserva y, al volver, se ponen al día.
- Ya no usa cuentas para encontrar dispositivos, ni el archivo de copia para vincular.

## 8. Lo que le toca a Auden móvil

1. Llevar `data` al servidor de Connect y desplegarlo (sección 1).
2. «Vincular un equipo» (el equipo muestra ese nombre en sus instrucciones): cámara, código escrito y el enlace
   `auden://link/<código>` en el manifiesto.
3. Lista de equipos vinculados, con estado y Desvincular, y el interruptor «Sincronizar biblioteca».
4. Sala de reproducción propia, un canal por vínculo, y quitar las salas por cuenta, Spotify, nombre y red.
5. Responder a `setup.get` con su copia de seguridad.
6. El motor de sincronización de la sección 6, pasando los cambios de un equipo a los demás.

Auden Web entra por la cuenta de YouTube Music: cuando el teléfono deje esas salas, dejará de encontrarlo. Hay que
decidir si se vincula igual que el equipo o si se queda sin Connect.
