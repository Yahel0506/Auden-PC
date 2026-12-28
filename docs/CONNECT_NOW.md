# Auden Connect: lo que se dice junto al estado

Contrato entre Auden móvil 2.5.1 y Auden Desktop 0.2.0. Lo define el hilo de móvil; si algo no encaja en PC, avisar
antes de cambiarlo. **No hace falta desplegar el servidor**: todo viaja en el mensaje `data` que ya está en línea desde
la 2.5.0, que el servidor pasa tal cual. `state`, `command`, `claim`, `transfer` y `takeover` quedan como estaban.

Las versiones anteriores ignoran `data` en la sala de reproducción, así que siguen funcionando igual que hoy.

## 1. Cómo viaja

En la **sala de reproducción** (no en el canal del vínculo), un `data` normal a un dispositivo:

`{"type":"data","to":"<deviceId>","data":"<JSON en texto>"}`

El texto es JSON simple, sin sellar ni partir (la cola ya va así en `state`). Siempre lleva `k`. Un `k` desconocido, un
texto que no es JSON o un campo con otro tipo se ignoran. Todos los campos marcados con `?` pueden faltar.

## 2. `now`: del que suena a cada uno de los demás en línea

```json
{"k":"now","v":1,
 "song":"dQw4w9WgXcQ","pos":61250,"at":1798491961000,"moving":true,"len":213000,
 "source":{"title":"Rock en español","type":"playlist","id":"VLPL…"},
 "auto":{"on":true,"chips":["known","popular","genre:rock"],"chip":"genre:rock","loading":false},
 "tiers":"cccuuaaaaaaaaaa"}
```

| campo | qué es |
|---|---|
| `song` | videoId de la canción cargada (la misma que `state.queue[state.index]`) |
| `pos`, `at` | posición en ms y la hora **del servidor** (`Date.now() + offsetMs`) en que era cierta |
| `moving` | `true` solo si de verdad está avanzando: `false` en pausa y también **mientras carga o hace buffer** |
| `len`? | duración real en ms, la del reproductor cuando la sabe |
| `source`? | desde dónde suena; falta si no se sabe |
| `auto.on` | la reproducción automática está activada |
| `auto.chips` | ids de los chips que se muestran, en orden. Cada app pone su propio texto. Son los que ya comparten las dos: `known`, `popular`, `discover`, `obscure`, `genre:<familia>` |
| `auto.chip` | id del elegido, o `null` |
| `auto.loading` | se están buscando canciones (los huecos de carga) |
| `tiers` | una letra por fila de `state.queue`: `c` contexto, `u` puesta a mano, `a` reproducción automática |

`source.type`: `album`, `playlist`, `artist`, `library`, `search`, `home`, `explore`, `history`, `replay`, `radio`, `link`,
`queue`, `other`. Uno desconocido se trata como `other`. `source.id` es el id de YouTube Music cuando lo hay. Textos de
hasta 300 caracteres.

**Cuándo se envía** (solo el dispositivo activo):

- Justo **antes** de cada `state` y de cada `claim`, y también cuando cambia `moving`, `len`, `source`, `auto` o `tiers`
  aunque el `state` no cambie. Mismo retardo de 120 ms.
- A un dispositivo que acaba de aparecer en línea en `devices`, y como respuesta a `now?`.
- Tras un salto en la canción, y si la posición real se separa más de 400 ms de la que los demás están calculando. Se
  comprueba en local cada 5 s; si no hay desvío, no se envía nada.

Ojo: el servidor descarta un `state` cuya posición esté a menos de 2.5 s de la que él calcula. Por eso la barra se
quedaba adelantada lo que tardaba en cargar la canción. `now` no pasa por ese filtro.

**Qué hace quien lo recibe** (solo si viene del dispositivo activo; el de uno que aún no lo es se guarda, porque su `claim`
viene justo detrás):

- **Barra (AUD-46):** si `now.song` es la canción del `state`, la posición es
  `pos + (moving ? ahoraServidor - at : 0)`, con tope en la duración, y manda sobre la del `state`. Si no coincide, o no ha
  llegado ningún `now`, se calcula como hasta ahora. Que `moving` sea `false` no cambia el botón: play o pausa lo dice
  `state.isPlaying`. Un comando propio (pausa, seek, siguiente) mueve este reloj al momento, igual que el del `state`.
- **Duración:** `len` si viene; si no, `durationSec`.
- **Desde dónde (AUD-47):** `source` vale para toda la cola que se muestra.
- **Secciones:** `tiers` se aplica si mide lo mismo que la cola; si no, se espera al siguiente.
- **Reproducción automática (AUD-48):** el interruptor propio se pone como `auto.on` (y se guarda: queda igual en los dos),
  y se muestran `chips`, `chip` y `loading` del que suena en lugar de los propios. Quien recibe **no** añade canciones por
  su cuenta: la cola es la del `state`.

## 3. `auto`: de un control al que suena

- `{"k":"auto","on":true}` o `false`: enciende o apaga la reproducción automática.
- `{"k":"auto","chip":"genre:rock"}` o `{"k":"auto","chip":null}`: elige un chip, o vuelve a la radio normal.

El activo hace lo mismo que si se tocara en él y publica `now` y `state`. Quien lo pide lo pinta ya, sin esperar.
Un chip que el activo no tiene se ignora.

## 4. `load`: de dónde sale lo que se manda a sonar

Cuando un control pone una lista en el otro (`command` `load`), envía **antes**, por el mismo socket:

`{"k":"load","song":"<videoId con que empieza>","source":{…}}`

El activo lo usa como origen del siguiente `load` de ese mismo dispositivo si empieza por esa canción (en 10 s). Así, al
tocar una playlist en el celular para que suene en la computadora, los dos muestran esa playlist y no «Auden Connect».

## 5. `now?`

`{"k":"now?"}`: un control lo envía al activo cuando recibe un `state` o un `welcome` con otro activo y no tiene su `now`.
Una vez por activo; una versión anterior no contesta.

## 6. Al pasar la música de un dispositivo a otro

El `takeover` solo trae el `state`. El que recibe la música conserva `source`, `tiers` y `auto` del último `now` del que la
tenía, si la canción o el tamaño de la cola coinciden, y desde ahí publica los suyos. Los chips pasan a ser los propios en
cuanto los calcula; el elegido se mantiene si también está entre ellos.

## 7. Lo que hoy falla en PC (leído en su código, rama principal, 27 dic)

- `localState()` (`app/src/auden/connect/session.ts`) dice `isPlaying: true` desde que empieza a cargar, con posición 0.
  Sigue así por compatibilidad; lo exacto va en `now.moving`.
- `toConnectTrack` manda la duración de la ficha, que puede faltar en filas de radio. La real del reproductor va en `len`.
- El espejo y el `load` ponen `source: {title: 'Auden Connect'}`; ahora se usa el `source` recibido.

En el móvil, la barra además no tenía duración mientras mostraba lo de otro dispositivo. Eso se arregla en su lado.
