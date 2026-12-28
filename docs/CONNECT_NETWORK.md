# Auden Connect: red de dispositivos

Contrato entre Auden móvil 2.5.1 y Auden Desktop 0.2.0. Lo define el hilo de móvil; si algo no encaja en PC, avisar antes
de cambiarlo. Amplía `docs/CONNECT_LINK.md` y convive con `CONNECT_NOW.md`.

**El servidor no cambia.** Todo va en el mensaje `data` que ya está en línea, sellado igual (sección 2 de CONNECT_LINK).
Se conservan el código de vinculación, `linkChannel(secreto)`, la sala de reproducción y toda la sección 6 salvo lo que
dice aquí la sección 7.

## 1. La idea

- Una **red** es un grupo de hasta **8 dispositivos** iguales: teléfono, tablet, computadora, TV. Ninguno manda.
- Cada dispositivo guarda la misma **lista de miembros** (quién está, cómo se llama) y la **sala de reproducción** común.
- **Cada par de dispositivos tiene su propio canal**, como hoy el teléfono con cada equipo. Un dispositivo abre un canal por
  cada otro miembro: 7 como mucho, más la sala. No hay una clave común que se pueda llevar el que se va.
- Desde cualquiera se añade, se quita y se cambia el nombre de cualquiera. El cambio pasa de unos a otros, también a los que
  estaban apagados cuando se conectan.

## 2. Identidad: la clave de cada dispositivo

Cada dispositivo crea una vez un par ECDH **P-256**. La pública (`pub`) es el punto sin comprimir: 65 bytes en hex, 130
caracteres, empieza por `04`. La privada se guarda donde los secretos de los vínculos y **nunca** va en la copia de seguridad.

Dos miembros que no se han vinculado con un código calculan el mismo secreto cada uno por su lado:

`secreto = hex(sha256("auden-connect:net:" + hex(X)))`, con `X` = los 32 bytes del ECDH (coordenada x, `deriveBits` 256).

Ese `secreto` se usa igual que el de un vínculo de siempre (sala y clave de la sección 4 de CONNECT_LINK).
**Si para ese dispositivo ya hay un secreto guardado de un código, se usa ese**, no el calculado.

Valores para comprobar (RFC 5903, 8.1):

- privada A `c88f01f510d9ac3f70a292daa2316de544e9aab8afe84049c62a9c57862d1433`
- `pub` A `04dad0b65394221cf9b051e1feca5787d098dfe637fc90b9ef945d0c37725811805271a0461cdb8252d61f1c456fa3e59ab1f45b33accf5f58389e0577b8990bb3`
- `pub` B `04d12dfb5289c8d4f81208b70270398c342296970a0bccb74c736fc7554494bf6356fbf3ca366cc23e8157854c13c58d6aac23f046ada30f8353e74f33039872ab`
- X `d6840f6b42f6edafd13116e0e12565202fef8e9ece7dce03812464d04b9442de`
- secreto `845981559c1a5df55a4de983b0d86054b6fc0e9c2b48e284cc2fb92cbe10d6e5`, sala del canal `f2b1107524c310cefc55b16765d7991b`

## 3. El mensaje `net`

```json
{"k":"net","v":1,
 "room":{"id":"<32 hex>","t":1798500000000,"d":"<deviceId>"},
 "dev":[{"id":"<deviceId>","plat":"android","in":true,"t":1798500000000,"d":"<deviceId>","pub":"04…",
         "name":"Tablet de Angel","nt":1798500000000,"nd":"<deviceId>"}]}
```

Es siempre la lista **entera**: el que la envía incluido, y también los que se quitaron (`in:false`).

- `plat`: `android`, `pc`, `tv`, `web` o `watch`. Uno desconocido se muestra como dispositivo sin más.
- `pub` falta en los que siguen en una versión anterior.
- Son tres datos con versión propia, y se resuelven como los registros de la biblioteca: gana la `t` mayor y, si empatan, la
  `d` mayor como texto. Un cambio usa `max(ahora del servidor, t anterior + 1)`.
  - **estar**: `in`, `pub` y `plat`, con `t` y `d`.
  - **nombre**: `name`, con `nt` y `nd`.
  - **sala**: `room.id`, con `t` y `d`.
- `name`: sin espacios a los lados, de 1 a 80 caracteres. Uno vacío o más largo se ignora o se corta.
- Los quitados se guardan sin límite de tiempo, hasta 64; al pasarse se olvida el más antiguo.
- Una entrada mal formada se ignora y el resto se usa.

**Al recibir `net`** de un miembro: se mezcla dato a dato.

1. Si lo propio cambió, se envía la lista resultante a los **demás** miembros en línea.
2. Si el resultado no es igual a lo recibido, se contesta con él al que la envió.
3. Si no cambia nada y es igual, silencio. Así termina siempre.

Que el nombre y el estar vayan aparte evita que cambiarle el nombre a uno lo devuelva a la red.

## 4. Saber si el otro lo entiende

`hi` añade `"net":1`. Todos los que lo dicen envían también `room` (la de la red).

`{"k":"hi","v":2,"name":"<nombre propio>","sync":true,"room":"<sala>","net":1}`

- A quien dice `net` se le envía `net` justo después de su `hi`, y **antes** del `digest`. De él se ignora `hi.room` y
  `hi.name`: vale lo que diga `net`.
- A quien no lo dice (2.5.0 o Desktop 0.1.0) no se le envía `net`. Ver la sección 8.

## 5. Añadir un dispositivo, desde cualquiera

**Los dos papeles valen en todos**: mostrar el código o leerlo. Código, QR, sala y clave no cambian (sección 3 de
CONNECT_LINK). En adelante A es quien lee o escribe el código y B quien lo muestra.

1. A envía el `pair` de siempre con su `net` completo:
   `{"k":"pair","key":"<64 hex>","room":"<sala>","device":{"id":"…","name":"…"},"net":{…sin "k"…}}`
2. B mezcla. Si quedarían más de 8 dentro, contesta `{"k":"pair.no","why":"full"}` y no guarda nada.
3. B contesta `{"k":"paired","device":{"id":"…","name":"…"},"net":{…ya mezclado…}}` y guarda el secreto `key` para A.
4. A mezcla lo que viene, guarda `key` para B y sale de la sala del código. Los dos abren su canal, y uno con cada miembro
   nuevo que hayan aprendido (sección 2). Los demás se enteran por `net`.

- Antes de enviar, A y B se apuntan a sí mismos con `in:true` y `t` de ahora: así vuelve a entrar uno que se había quitado.
  Si al juntar las dos redes alguno de los dos sigue apuntado como fuera (relojes desfasados), quien junta lo vuelve a apuntar
  dentro con `max(ahora, t anterior + 1)` y conserva su `pub`.
- Quien aún no tiene red manda su sala con `t:1`; se queda la del que ya la tenía.
- **Si los dos ya tenían red, las dos se vuelven una sola**, con todos sus dispositivos y sus bibliotecas sumadas.
- Vincular enciende Connect, como hoy.
- «Configurar desde tu teléfono» (`setup.get`) no cambia: se le pide a quien leyó el código. Uno que no pueda, `setup.no`.

## 6. Quitar, salir y cambiar el nombre

**Nombre.** Cualquiera cambia el de cualquiera: `name`, `nt`, `nd` nuevos y `net` a los que estén en línea. Si dos lo cambian
a la vez, queda el último. El nombre propio de fábrica (modelo o nombre del equipo) va con `nt:1`, así que cualquier cambio
hecho a mano le gana. En `hello`, `hi` y `pair` cada uno usa su nombre de la red. Al mostrar dispositivos (salida de audio,
Ajustes) manda el nombre de la red sobre el que diga la sala.

**Quitar a X desde A:**

1. A marca a X `in:false` y crea **otra sala de reproducción** al azar, todo con `t` de ahora.
2. Si X está en línea, le envía `{"k":"unlink"}`. Borra el secreto de X y cierra ese canal.
3. Envía `net` a los demás. Cada uno que aprende que X salió hace el paso 2 y se pasa a la sala nueva.
4. Quien estaba apagado se entera al conectar con cualquiera de los que quedan.

X ya no puede volver: no conoce la sala nueva y nadie abre un canal con él. Solo entra otra vez con un código.

**X recibe `unlink` de uno que dice `net`**: está fuera. Olvida la red entera (miembros, secretos, sala y su par de claves).
Su música se queda. No contesta con `net`.

**Salir uno mismo:** se marca `in:false`, envía `net` a los que estén en línea (y `unlink` a los de versión anterior) y olvida
la red. La sala la cambia entonces el miembro en línea con el `deviceId` menor, no el que se va; si en 10 s nadie lo hizo,
cualquiera de los que quedan.

**Límites, dichos tal cual:** un dispositivo apagado al que se quita no recibe aviso; al volver ve a todos como no conectados
y puede salir él mismo. Y si dos estaban apagados y uno de ellos es el quitado, se verán entre sí hasta que el otro hable
con alguien que lo sepa.

## 7. La biblioteca entre más de dos

La sección 6 de CONNECT_LINK sigue igual entre cada par. Cambia esto, porque ahora un cambio llega por varios caminos:

- **Confirmado se lleva por dispositivo**, también en el equipo: un conjunto de ids por registro, no un sí o no.
- Lo que llega y se acepta **se pasa a los demás en línea**, menos al que lo trajo. Lo que ya se tenía no se acepta y no se
  pasa: por eso no da vueltas.
- Un registro recibido queda confirmado por **quien lo trajo y por su autor** (`d`, si es miembro).
- **Borrados:** algo cuenta como «sin confirmar» solo si no lo confirmaron **ni quien trae el borrado ni quien lo hizo**
  (`d`). Sin esto, un borrado que llega primero por otro dispositivo haría volver la lista.
- **Al entrar uno nuevo**, cada miembro marca lo suyo como en la primera vinculación, pero solo respecto a él.
- **Unir copias del mismo álbum o playlist**: lo hace solo un dispositivo `android`, el de `deviceId` menor entre los que
  están en línea y sincronizan. Se queda la copia de `createdAt` menor y, si empatan, la de `id` menor. Ya no «la propia»:
  dos teléfonos se borrarían una cada uno.
- `play` no cambia: cada uno escribe solo lo suyo.
- «Sincronizar biblioteca» es de cada dispositivo. Uno apagado no recibe ni pasa nada; los demás siguen entre ellos.

## 8. Los vínculos que ya existen y las versiones anteriores

**Nadie tiene que vincular otra vez.** Al abrir la versión nueva con vínculos guardados:

- Se crea el par de claves y la lista: uno mismo (`in:true`, `t` de ahora, `nt:1`) y cada vínculo (`in:true`, `t:1`, sin
  `pub`, nombre con `nt:0` y `nd:""`). La sala es la que ya había, con `t:1`.
- El secreto guardado se sigue usando.
- Cuando el otro se actualiza, manda su `pub` por el canal de siempre. Dos computadoras del mismo teléfono se conocen entonces
  por él y abren su propio canal.

**Con uno de versión anterior** (sin `net` en `hi`):

- Sigue vinculado solo con el que lo vinculó, que le habla como hasta hoy: `hi` con `room`, biblioteca y `unlink`.
- Está en la lista de todos, sin `pub`. Los demás no abren canal con él; si está conectado se sabe por la sala de reproducción.
- Se le puede cambiar el nombre desde cualquiera y se ve en toda la red, menos en su propia pantalla. Su `hi.name` solo cuenta
  la primera vez, o cuando cambia respecto al último que dijo.
- Si se le quita desde otro, el que tiene su canal le envía el `unlink`. Si él se desvincula, el que recibe su `unlink` lo
  marca `in:false` y cambia la sala.
- **Desktop 0.1.0** acepta un solo dispositivo y toma la sala de su `hi`: al cambiarla, basta con enviarle otro `hi`.
- **Móvil 2.5.0** decide su sala y no acepta otra: la red adopta la de su `hi` (con `t` de ahora). Mientras no se actualice, la
  sala no se puede cambiar al quitar a alguien. Con dos móviles 2.5.0 en la misma red vale la del primero; el otro sincroniza
  la biblioteca, pero no comparte reproducción.

## 9. Lo que se ve, en los dos

Ajustes, Dispositivos (y lo mismo desde la salida de audio):

- Primero **este dispositivo**, marcado así, con su nombre. Tocarlo: cambiar el nombre, salir de la red.
- Después los demás, con su tipo y si están conectados. Tocar uno: cambiar su nombre, quitarlo de la red.
- **Añadir un dispositivo**: mostrar un código aquí, o leer o escribir el de otro. En PC no hay cámara: mostrar o escribir.
- «Sincronizar biblioteca», como hoy.

Los textos dejan de decir «teléfono» o «computadora» cuando hablan de los demás: «dispositivo».

## 10. Fuera de aquí

- **Auden Web** sigue como está: no entra en la red.
- **TV**: el protocolo la admite (`plat` `tv`, mostrando el código). Su pantalla se decide aparte.
