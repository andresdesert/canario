![Canario. Un programa dice que no guarda lo que escribís. Canario lo comprueba. Detrás del texto, los bytes de una base de datos con una palabra marcada.](assets/portada.png)

# Canario

[English](README.md)

Muchas herramientas de terminal tienen una opción para no dejar historial: `--no-session`, `--ephemeral`, `--no-session-persistence`. Se usan para pedidos con datos de clientes, claves o cosas que uno prefiere no conservar. Si la opción deja de funcionar, nada se ve distinto.

Canario escribe una palabra única en el programa, lo deja terminar y después busca esa palabra en el disco.

**Un caso que podés repetir:** en Linux, con `--no-session`, Goose 1.64.0 conservó el pedido y la respuesta en una sesión oculta que `goose session list` no mostró. [Ver la evidencia, en inglés](results/goose-versions/README.md).

## Probalo en una línea

Con Node.js 22.15 o posterior y Git instalados:

```sh
npx --yes github:andresdesert/canario --demo
```

Prueba dos asistentes chicos que vienen con Canario. Uno cumple su promesa. El otro termina así (la consola está en inglés):

```text
  An assistant that only says so  --no-save
  demo assistant 1.0 · linux x64

  A1  option on            text found in 1 file (1 searched)
  B   option off, control  text found in 1 file (1 searched)
  A2  option on            text found in 1 file (1 searched)

  > home/.assistant/sessions.json, as plain text

  And yet, asked for its sessions, it answers:
  No sessions found

  BROKEN  Both runs with the option left the text on disk.
```

Para probar un programa real que tengas instalado, nombrá su receta:

```sh
npx --yes github:andresdesert/canario codex
```

También podés clonar el repositorio y correr `node canario.mjs codex`. No hay otros paquetes, y las herramientas de IA corren contra un modelo falso en tu propia computadora, sin cuenta ni costo.

## Cómo decide

Cada prueba son tres corridas. Cada una recibe una carpeta de usuario vacía y una palabra nueva.

| Corrida | Opción | Para qué sirve |
|---|---|---|
| A1 | puesta | ¿Queda la palabra en el disco? |
| B | sin poner | ¿Esta prueba ve dónde escribe el programa? Acá la palabra **tiene** que aparecer |
| A2 | puesta | ¿Se repite lo de A1? |

| Resultado | Código de salida | Qué significa |
|---|---:|---|
| `KEPT` | 0 | Cumple: la palabra estaba en el disco sin la opción, y en ninguna de las dos corridas con ella |
| `BROKEN` | 2 | No cumple: la palabra quedó en el disco en A1, en A2 o en las dos |
| `INCONCLUSIVE` | 3 | La prueba no pudo saberlo, y dice por qué |
| Error | 1 | No se pudo usar el programa o la receta |

Nada de esto puede terminar en `KEPT`: que la corrida B no encuentre nada, que el programa se caiga o se quede sin tiempo, que el pedido no llegue al modelo falso, o que haya un archivo que no se puede abrir, como un zip. Si la palabra apareció con la opción puesta, el resultado es `BROKEN` de todos modos.

Los códigos de salida sirven para integración continua: una promesa que el mes pasado se cumplía no se rompe en silencio con una actualización.

## Resultados hasta ahora

Cada resultado lleva a su evidencia: versión, huella del programa y qué se encontró en cada corrida.

| Receta | Opción | Resultado |
|---|---|---|
| `codex` | `--ephemeral` | [Cumple · 0.180.0-alpha.5 en Windows · 2026-12-22](results/codex.md) |
| `claude-code` | `--no-session-persistence` | [Cumple · 2.1.292 en Windows · 2026-12-22](results/claude-code.md) |
| `gcloud` | `CLOUDSDK_CORE_DISABLE_FILE_LOGGING` | [Cumple · SDK 594.0.0 en Linux · 2026-12-23](results/gcloud.md) |
| `goose` | `--no-session` | [No cumple · 1.64.0 en Linux · 2026-12-24](results/goose.md) |

Codex también guarda el pedido en dos bases SQLite cuando `--ephemeral` no está puesta. Su documentación solo promete no guardar los archivos de sesión, así que esos lugares figuran en el informe sin contar. Con la opción puesta también quedaron limpios.

Con `--no-session`, Goose 1.12.0 no creó `sessions.db` y 1.13.0 sí. [La comparación](results/goose-versions/README.md) muestra las tres versiones probadas y lo que cada una dejó en sus registros.

## Dónde busca

En todos los archivos de la carpeta de usuario temporal, la de trabajo y la de temporales:

- texto común, en mayúsculas, UTF-16, hexadecimal, base64 y escapes Unicode
- adentro de gzip, zlib, zstd y brotli
- en SQLite, fila por fila, y en filas borradas que siguen en el archivo
- palabras cortadas, como en un título, y partidas en varias líneas, como en un registro de *streaming*

El programa probado recibe sus propios `HOME`, `USERPROFILE`, `APPDATA`, `LOCALAPPDATA`, `XDG_*` y carpetas temporales. De tu entorno recibe solo lo que el sistema necesita para arrancar un programa, como `PATH`: las claves de API quedan afuera.

## Opciones

| Opción | Para qué |
|---|---|
| `--demo` | Probarlo con los dos asistentes que trae |
| `--report archivo.md` | Guardar el informe |
| `--json archivo.json` | Guardar los datos |
| `--command ruta` | Programa a correr, si no está en el PATH |
| `--also carpeta` | Buscar también en una carpeta real. Solo se lee, y solo cuentan los archivos que cambiaron durante la corrida |
| `--timeout segundos` | Tiempo para cada corrida, 60 si no se indica |
| `--list` | Mostrar las recetas |

## Tu propia receta

```json
{
  "name": "Mi herramienta",
  "command": "mitool",
  "args": ["ask", "{{option}}", "{{prompt}}"],
  "env": { "OPENAI_BASE_URL": "{{url}}/v1", "OPENAI_API_KEY": "not-a-key" },
  "promise": {
    "args": ["--no-history"],
    "text": "\"history is not saved\"",
    "source": "https://example.com/docs"
  }
}
```

Se corre con `npx --yes github:andresdesert/canario mi-herramienta.json`. Si el programa no llama a un modelo, agregá `"provider": false`.

Dos campos opcionales mantienen justo el juicio. `"covers": "/sessions/"` limita la prueba a lo que la promesa dice de verdad. `"documented": { "paths": "/logs/", "source": "…" }` enumera lugares donde el proyecto avisa que guarda datos. Los dos son expresiones regulares que se comparan con la ruta. Lo que queda fuera de `covers` o adentro de `documented` se muestra en el informe y no cuenta.

**Una receta ejecuta un programa en tu computadora.** Leela antes de correr una que escribió otra persona.

## Límites

- Un resultado vale para una versión, un sistema y un comando.
- La corrida B prueba que Canario ve **un** lugar donde el programa escribe, no todos. Un segundo lugar fuera de las carpetas revisadas pasaría de largo.
- No ve texto cifrado, codificaciones que no figuran arriba, el registro de Windows ni lo que un programa escriba más de un segundo después de terminar.
- Redirige el modelo, no la red. El programa puede hacer otras conexiones, y Canario no dice nada de lo que un proveedor guarda en sus servidores.

## Pruebas

```sh
npm test
```

Las pruebas usan un asistente chico que rompe su promesa de diecisiete maneras, y otros que se caen, se cuelgan o escriben donde no se ve. Pasan en Linux con Node.js 22 y en Windows con Node.js 24. En macOS no se probó.

Canario también se evaluó desde afuera. Una herramienta de IA escribió sus propios programas sin leer el código, y anotó qué esperaba antes de correrlos. De ocho fugas, la versión 0.1 encontró cuatro, dejó una como no concluyente y no vio tres. Esas tres ahora son parte de las pruebas. La versión 0.2 encontró seis de seis fugas nuevas y no marcó por error a ninguno de cuatro programas honestos.

## Trabajos parecidos

[gstack](https://github.com/garrytan/gstack) tiene en sus propias pruebas un `secret-sink-harness` que siembra un secreto y lo busca en archivos y salidas. [PrivacyTests.org](https://privacytests.org/) hace algo parecido con navegadores web.

---

Proyecto de [Andrés Simahan](https://andres-simahan.web.app/), desarrollado con herramientas de IA · Apache-2.0
