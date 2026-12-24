# Corrección al protocolo de Auden Connect (para Auden móvil)

Corrige la **sección 6, «Sincronizar»**, de `CONNECT_LINK.md`. Todo lo demás sigue igual: servidor y mensaje `data`,
sellado, vincular, las dos salas, `unlink` y configurar desde el teléfono. Auden Desktop ya funciona así; **no es
compatible con la sección 6 anterior**, y por eso `hi` pasa a `v: 2`.

## Versión vieja contra versión nueva

- `hi` lleva ahora `"v":2`. Solo se sincroniza si los dos dicen `v: 2` y `sync: true`.
- Con otra `v`, o sin ella, no se envía ni se aplica ningún `digest`, `index`, `put` ni `ack`. No se pierde nada: cada uno
  sigue apuntando sus cambios, y se ponen al día cuando los dos tengan la versión nueva.
- Vincular, reproducir, desvincular y configurar desde el teléfono funcionan con cualquier `v`.
- En el móvil, `LinkHub.kt` pone `theySync = true` al recibir un `digest`, `index` o `put`: eso ya solo vale con `v: 2`.
- Lo guardado con el formato anterior (la tabla de sincronización, no la biblioteca) se descarta una vez. La primera
  sincronización vuelve a sumar las dos bibliotecas. Se conservan los `play` de otros dispositivos, o se contarían dos veces.

## Por qué

1. Renombrar una lista en un lado y agregarle después una canción en el otro perdía el nombre nuevo.
2. Borrar una lista en un lado y cambiarla en el otro, sin conexión, perdía canciones.

Ahora los cambios hechos por separado a cosas distintas se conservan todos, y una lista borrada en un lado y cambiada en
el otro se conserva entera. Si los dos cambian **lo mismo**, sigue ganando el más reciente.

## Cambio 1: los datos de una lista van por separado

Colección nueva, `detail`. El orden es ahora `list`, `detail`, `item`, `artist`, `play`, y `digest` lleva las cinco.

| | antes | ahora |
| --- | --- | --- |
| `list` | `{title, createdAt, pinned, sourceId, kind, coverUrl, note, order}` | `{title, createdAt, sourceId, kind}` |
| `detail` | no existía | id `<id de lista>\n<dato>`, con versión `(t, d)` propia |

| dato | valor | sin registro si |
| --- | --- | --- |
| `title` | texto | nunca, salvo en `liked`, que no lo tiene |
| `pinned` | `true` | no está fijada |
| `cover` | URL `http(s)` | no hay portada web |
| `note` | texto | no hay nota |
| `order` | array de claves de canción | nunca |

- Un dato que tenía registro y vuelve a su estado inicial pasa a `null`.
- El `title` de `list` solo sirve para crearla. Cambiar el nombre cambia el `detail`, no el `list`.
- Agregar una canción cambia su `item` y el `order`; ya no toca `list`.
- Al recibir `cover` en `null` se conserva la portada hecha en el dispositivo.
- Al crear una lista recibida, su nombre y su orden provisionales **no son cambios propios**: se apuntan con `t = 0` y
  `d = ""`, para que gane lo que llegue después.

### Fijadas

- La única fuente es la lista de fijadas de la interfaz (en el móvil, `AppSettings.pinnedPlaylists`). Auden Desktop leía otro
  campo, y por eso no se sincronizaban; ya está corregido.
- `liked` también se puede fijar: `detail` con id `liked\npinned`.
- Fijar es `true`; desfijar, `null`. **No** se envía `false`.
- Si llega una fijada y ya hay 6: no se quita otra ni se devuelve `null`. Se guarda el registro y se sigue contando como
  `true`, recordando que aquí no cupo. Es el `pinRefused` del móvil, que pasa de `list` al `detail` `pinned`. No se fija sola
  al quedar sitio; si se fija a mano, pasa a ser una normal.
- Una que llega se pone al final. El orden de las fijadas no viaja.
- Las fijadas que no son listas de la biblioteca no se tocan ni se envían. Al borrar una lista se quita de las fijadas.

## Cambio 2: mensaje nuevo `ack`

`{"k":"ack","c":"<colección>","r":[[id,t,d],…]}`

- Contesta a cada `put`, menos a los de `play`, con las versiones recibidas, y sale **antes** que cualquier otra cosa.
- No incluye los `item` y `detail` ignorados por ser de una lista borrada aquí.

Cada registro cambiado aquí queda **sin confirmar** hasta que el otro tiene esa versión exacta. Lo confirma un `ack`, un
`index` con la misma `t` y `d`, o un `digest` igual en esa colección. Haberlo enviado no basta.

**En el teléfono la marca es por equipo vinculado**: lo que llega de un equipo queda sin confirmar para los demás.

La marca `fresh` («lo que ya estaba al vincular») se quita igual, al confirmarse, y no al enviarse.

## Cambio 3: borrar una lista

**Al borrarla aquí:** un solo registro, `list` a `null`. Sus `item` y `detail` se **olvidan**: se quitan del registro, sin
marcarlos como borrados. Mientras siga borrada, los que lleguen se ignoran y no se confirman.

**Al recibir un `list` en `null` más nuevo que el propio:**

- Si hay algo de esa lista sin confirmar para ese equipo, **no se borra**. Cuenta el propio `list`, un `item` presente o
  un `detail` con valor, menos `order`. Entonces:
  1. `list` queda con `t = t del borrado + 1`, `d` propio y sin confirmar.
  2. Se envían su `list`, todos sus `detail` y todos sus `item`, en ese orden, aunque ya se hubieran enviado.
- Si no lo hay, se borra la lista y se olvidan sus `item` y `detail`.

Quitar canciones o reordenar no salva una lista borrada en el otro lado.

Quitar **una canción** no cambia: su `item` pasa a `null`.

## Importante: apuntar los cambios sin conexión

`t` es la hora en que se hizo el cambio, no la de reconectar. El móvil tiene que registrar los cambios también sin red y
con Connect o «Sincronizar biblioteca» apagados. Si los descubre todos al reconectar, parecerán los más recientes y ganarán a los de Desktop.

## Casos que debe pasar

La lista «Viaje» tiene las canciones a, b y c, y está igual en los dos. Los cambios se hacen sin conexión, en este orden:

| primero | después | resultado en los dos |
| --- | --- | --- |
| el móvil la renombra | Desktop agrega d | nombre nuevo, con a, b, c, d |
| el móvil agrega d | Desktop agrega e | a, b, c, e, d (manda el orden más reciente; lo que no nombra va al final) |
| el móvil quita a | Desktop agrega d | b, c, d |
| el móvil la borra | Desktop agrega d | la lista, con a, b, c, d |
| el móvil agrega d | Desktop la borra | la lista, con a, b, c, d |
| el móvil la borra | nadie más la toca | borrada |
| el móvil agrega d y luego la borra | nadie más la toca | borrada |
| los dos la renombran | | el nombre más reciente |
| el móvil fija la lista y Me gusta | nadie más las toca | fijadas en los dos |
| el móvil la fija y Desktop ya tiene 6 | Desktop le agrega d | sigue fijada solo en el móvil; d en los dos |
| estaba fijada en los dos y el móvil la desfija | Desktop agrega d | sin fijar en los dos, con d |
| el móvil oye una canción 2 veces | Desktop la oye 1 vez | 3 en los dos, también tras reconectar |

Al terminar, los dos `digest` deben ser iguales y no debe quedar nada sin confirmar.

Referencia: `app/src/auden/connect/link/sync.ts`, `link.ts` y `sync.test.ts` de Auden-PC. El contrato completo ya
corregido es `docs/CONNECT_LINK.md`.
