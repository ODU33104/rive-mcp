# rive-mcp

**Crea, edita, inspecciona, renderiza y previsualiza en vivo animaciones de Rive (`.riv`) desde Claude, sin editor de Rive y sin suscripción. El servidor se ejecuta en tu equipo; las pocas llamadas externas aparecen en [Acceso a la red](#network-access).**

|  | MCP oficial de Rive | CLI oficial de Rive | Generadores de imagen a mascota | **rive-mcp** |
|---|---|---|---|---|
| Necesita el editor abierto | Sí (escritorio) | No | No | **No** |
| Crea `.riv` desde cero | En el editor | Desde texto RML | Desde una imagen | **Desde una especificación de escena en JSON** |
| Edita archivos `.riv` existentes | El archivo abierto | No | No | **Sí, sin pérdidas** |
| Renderiza vistas previas para que la IA las revise | — | Capturas | — | **Fotogramas, GIF/APNG/vídeo, paquete de crítica** |
| Lint / reparación / comprobación por runtime | — | Pruebas | — | **Sí** |
| Studio local con chat entre persona e IA | El propio editor | — | — | **Sí** |
| Licencia | Plan de Rive | Plan de Rive | Planes de pago | **FSL-1.1-MIT (Fair Source; cada versión pasa a MIT a los 2 años)** |

Hoja de ruta: [docs/ROADMAP.md](./docs/ROADMAP.md). Para verificar archivos `.riv` en CI usa la [GitHub Action](./docs/github-action.md), o la pestaña Verify del Studio local.

🌐 [English](./README.md) | [日本語](./README.ja.md) | [简体中文](./README.zh-CN.md) | [한국어](./README.ko.md) | **Español** | [Français](./README.fr.md) | [Deutsch](./README.de.md) | [Português (Brasil)](./README.pt-BR.md)

**Sitio web: [rive-mcp.pages.dev](https://rive-mcp.pages.dev)**

[![rive-mcp on Glama](https://glama.ai/mcp/servers/ODU33104/rive-mcp/badges/score.svg)](https://glama.ai/mcp/servers/ODU33104/rive-mcp)

Todo lo que se mueve allí es un archivo `.riv` hecho con rive-mcp. Puedes abrir la ballena en Studio dentro de la propia página y editarla sin instalar nada.

<p align="center"><a href="https://rive-mcp.pages.dev"><img src="docs/media/site-hero.gif" width="720" alt="El sitio de rive-mcp: una ballena hecha con rive-mcp nada por un arrecife"></a></p>

## Empieza a crear con v0.15

Elige entre 70 plantillas vectoriales editables, ajusta color, tema, velocidad y tamaño, prueba entradas de estado y descarga un .riv validado. Studio local no necesita cliente MCP. Los comandos usan el paquete publicado en npm.

```bash
npx -y rive-mcp-server setup   # comprueba el entorno e instala Chromium solo si no encuentra un navegador
npx -y rive-mcp-server studio
```

Abre la URL privada, elige Plantillas y sigue la guía de tres pasos. Sin API de IA externa ni sobrescritura del proyecto activo.

<p align="center"><img src="docs/media/gallery-demo.gif" width="640" alt="Template gallery: change color and theme, then download a validated .riv"></p>

[Vistas previas reales y demo](https://github.com/ODU33104/rive-mcp/actions/workflows/first-experience.yml) · [Pruebas y limitaciones](docs/v0.13-first-experience.md)

rive-mcp es un servidor MCP (Model Context Protocol) gratuito que da a Claude, o a cualquier cliente MCP, control total sobre los archivos `.riv`. A diferencia del MCP oficial de Rive, que requiere tener el editor en ejecución, o de los servidores de terceros de pago, funciona solo con un archivo `.riv`. Incluso puede **crear archivos `.riv` desde cero**, serializando directamente el formato binario.

El renderizado ejecuta el **runtime oficial de Rive** (WASM de `@rive-app/canvas-advanced`) dentro de headless Chromium, así que las vistas previas siguen la salida del runtime, salvo las diferencias de Canvas2D enumeradas en [Limitaciones](#limitations).

![Captura de pantalla del Studio](docs/media/studio-overview-v05-en.jpg)

<p align="center"><img src="docs/media/showcase-weather.gif" width="380" alt="Widget del clima creado con el flujo tokens → assets profesionales → presets → revisión (arte: Twemoji)"></p>
<p align="center"><i>Esta animación se generó por completo con <code>riv_create</code>, sin intervención del editor de Rive.</i></p>

## Destacados

- **Generación de `.riv` desde JSON**: formas, degradados, PNG incrustados, texto (incluido el texto sobre trayectoria), huesos y skinning, IK, deformación de malla, animación por fotogramas clave con easing, máquinas de estados multicapa, listeners, eventos, horneado de física, partículas y audio incrustado (WAV/MP3/FLAC) que se dispara desde la línea de tiempo o desde una máquina de estados
- **Escenarios en pocas líneas**: los `generators` de la especificación de escena dibujan bancos de peces, grupos que orbitan, ramas que se mecen, tentáculos y burbujas que suben a partir de una semilla, en bucles sin costuras. `"smooth": true` dibuja una curva que pasa por los puntos que indiques, una pista `points` transforma un contorno en otro, y `dots` coloca cientos de puntos pequeños dentro de una forma
- **Calidad profesional por diseño**: 28 presets de movimiento semánticos (`pop-in`, `rise-in` escalonado, `breathing`, `stagger-in`, `parallax-drift`, `shimmer`, …) con amplitudes y easings ajustados por profesionales, un generador de tokens de diseño en OKLCH (`riv_design_tokens`), reglas de lint de calidad de movimiento (movimiento lineal robótico, teletransportes, falta de escalonado) y un ciclo de revisión en una sola llamada (`riv_critique`: fotogramas, métricas objetivas y lista de puntuación)
- **Flujo para arte vectorial real**: importa SVG (de Figma, Illustrator, Iconify o de conjuntos de SVG de npm, como `@twemoji/svg` sin conexión) como trazados Bézier auténticos (`riv_import_svg`, `riv_asset_search`). Descompone archivos `.riv` existentes en especificaciones editables, **incluidos los degradados, los modos de fusión y las pistas de animación ajustadas a mano** (`riv_decompile`). También admite trim paths (trazado progresivo), máscaras de recorte, modos de fusión (sombras con `multiply`, brillos con `screen`), movimiento siguiendo una trayectoria, solos y manejadores de Bézier desvinculados en la especificación de la escena.
- **Trazos y efectos de composición**: trazos interiores o exteriores, líneas discontinuas, degradados angulares, imágenes como relleno o trazo, mezcla aditiva, máscaras de capa con bordes suaves y caché de mapa de bits para obras pesadas, todo desde la especificación de la escena. La vista previa local no dibuja las máscaras de capa ni la intensidad parcial de la mezcla aditiva, y `riv_create` te avisa al usarlas
- **Edición sin pérdidas de `.riv` existentes**: cambia cualquier propiedad, sustituye texto o elimina subárboles (las referencias se reasignan automáticamente).
- **Studio web local**: interfaz de tres paneles al estilo del editor de Rive (jerarquía, lienzo con selección y arrastre con clic, inspector y línea de tiempo) con hot reload. Los cambios se aplican en vivo. Incluye además un **editor de curvas Bézier** para ajustar a mano el easing de los fotogramas clave (arrastre de puntos de control, cambio entre hold, linear y cubic, y 10 presets de un clic), una **vista de grafo de la máquina de estados** (nodos con capas, estados y transiciones, con hallazgos de lint y resaltado del estado durante la reproducción) y una superposición de **onion skin** (de 0 a 5 fotogramas vecinos) para revisar el movimiento de un vistazo.
- **El Studio sigue creciendo**: sustitución de imágenes incrustadas por arrastrar y soltar (intercambio sin pérdidas), pestañas para varios artboards, guardado, restauración y borrado de instantáneas con nombre, selección múltiple en la dope sheet con rectángulo de selección o Mayús + clic, arrastre en grupo y copiar y pegar con Ctrl+C/V, y una superposición de huesos con posado FK por arrastre que se hornea directamente en un fotograma clave.
- **Bucle humano ⇄ IA**: un **chat de Agent** bidireccional dentro del Studio. El comentario se escribe junto con la selección, el artboard, la animación y el tiempo actuales. La IA lo recoge mediante `riv_studio_notes`, corrige el archivo y responde en el mismo hilo, y el navegador se actualiza al instante.
- **Rigging automático de personajes**: una sola llamada convierte un PNG de personaje en un `.riv` con rig, con partes recortadas, malla de cabeza con skinning por huesos, parpadeo, animaciones idle y happy y una máquina de estados.
- **Data binding y herramientas de pipeline**: `riv_inspect` decodifica las definiciones de ViewModel, las instancias (con sus valores resueltos), los enums, los converters y las conexiones de bind, una inspección de data binding que todavía pocas herramientas ofrecen. `riv_batch_render` exporta muchos archivos en varios formatos con una sola llamada compatible con globs, pensada para CI, y `riv_ab_compare` une dos archivos lado a lado en un único GIF/APNG con etiquetas para revisar el diseño.
- **Comprobar y reparar antes de publicar** — `riv_preflight` informa, por runtime (web, iOS, Android, Flutter, Unity, React Native), de lo que una tabla con fuente documentada puede confirmar y marca `unknown` el resto; `riv_repair` corrige los avisos de lint de uno en uno y omite cualquier cambio que altere el renderizado; `riv_export_lottie` lista lo que se pierde o se aproxima
- **Probado de extremo a extremo**: `test/e2e.mjs` arranca el servidor y llama a sus herramientas por JSON-RPC sobre `samples/vehicles.riv`; los archivos generados se cargan, se renderizan y se controlan con la máquina de estados mediante el runtime oficial en esas pruebas.

## Plantillas en detalle

El movimiento de las 50 plantillas que no son de personaje se calcula con un modelo de resorte y se guarda en keyframes cuya velocidad es continua entre segmentos. Medido en el runtime real a 240 Hz, ninguna presenta cambios bruscos de velocidad, las uniones de los bucles difieren menos de un 0.5% en valor, y las plantillas controladas por números (anillo y barra de progreso, indicador de batería, velocímetro) siguen su entrada exactamente en cada entero de 0 a 100. La medición solo cubre posición, rotación y escala; las plantillas de personaje aún no están incluidas.

Para guardar tu propia escena como plantilla, pásala a `riv_quick_create` con `scene` y `register: {"id": "my-hero-card", "label": "Hero card"}`. Los ids deben empezar por `my-`, usar solo letras minúsculas, dígitos y guiones, y tener como máximo 40 caracteres. No se pueden reutilizar ids integrados, y un id existente se rechaza salvo que indiques `overwrite: true`. Cada plantilla se guarda como un archivo JSON en la carpeta indicada por `RIVE_MCP_TEMPLATES_DIR` (por defecto `~/.rive-mcp/templates`) y después se usa con `template: "my-hero-card"`. Las plantillas personalizadas no pueden contener texto ni imágenes, y las registradas aparecen en la galería de Studio en la categoría "custom".

Para combinar plantillas integradas en un solo archivo, pasa `compose` a `riv_quick_create` con de 2 a 4 plantillas. Cada entrada admite su propia personalización y un `name` opcional, y cada una se escribe como un artboard separado dentro del mismo .riv. La personalización de nivel superior no se puede combinar con `compose`. En la galería de Studio, los favoritos y los presets se pueden exportar a `rive-mcp-gallery-settings.json` y volver a importar; los valores no válidos y las claves duplicadas se rechazan, los presets válidos existentes se conservan y los conflictos se informan. En el modo Animate, con keyframes seleccionados, las flechas izquierda y derecha los mueven 1 fotograma, y Shift+izquierda y Shift+derecha los mueven 10 fotogramas.

## Herramientas (42)

| Herramienta | Qué hace |
|---|---|
| `riv_quick_create` | Crea y valida plantillas; previsualiza o guarda .riv. `batch` con `outDir` genera varias plantillas en una sola llamada y devuelve una hoja de contactos |
| `riv_doctor` | Diagnostica Node, navegador, WASM, puertos y renderizado. |
| `riv_list` | Busca de forma recursiva archivos `.riv` (tamaño y versión de formato) |
| `riv_inspect` | Metadatos completos: artboards, animaciones (duración, fps, bucle), máquinas de estados y sus entradas, y la estructura de data binding (definiciones de ViewModel, instancias con valores resueltos, enums, converters y conexiones de bind) cuando el archivo la usa |
| `riv_verify` | Verifica una máquina de estados: explora combinaciones de entradas (acotado, con semilla fija) y guarda los estados alcanzados, fotogramas representativos y un informe HTML/JSON. CLI: `rive-mcp verify <file.riv>` (código de salida 0/1 para CI) |
| `riv_contract` | Genera código tipado a partir de las definiciones de ViewModel y entradas, y detecta cambios incompatibles entre versiones. CLI: `rive-mcp contract <file.riv> [--check baseline.json]`. Ver [docs/contract.md](./docs/contract.md) |
| `riv_lint` | Diagnóstico estático: referencias rotas, recursos incrustados demasiado grandes, estados inalcanzables en la máquina de estados, autotransiciones incondicionales (riesgo de bucle infinito), entradas sin usar, easing descartado en silencio en el último fotograma clave de una pista y **reglas de calidad de movimiento** (movimiento "robótico" todo lineal, objetos que se teletransportan, falta de escalonado, escala asimétrica) |
| `riv_perf` | Reproduce un archivo en el navegador sin interfaz y muestra los fps, el tiempo de JavaScript por fotograma, las curvas y las llamadas de dibujo, además de las formas que se reconstruyen en cada fotograma. Las cifras son estimaciones para el equipo en uso |
| `riv_preview` | Reproduce un `.riv` dentro del chat, con recorrido temporal, entradas y valores de ViewModel (clientes compatibles con MCP Apps). Los demás reciben un resumen en texto y una imagen fija |
| `riv_render_frame` | Renderiza cualquier instante a PNG (imagen en línea y archivo) |
| `riv_render_gif` | Convierte una animación en un GIF de vista previa |
| `riv_render_apng` | Exportación a PNG animado: color de 24 bits y transparencia alfa (se reproduce en GitHub) |
| `riv_render_video` | Graba una animación o una máquina de estados en vídeo WebM |
| `riv_render_sprites` | Hoja de sprites en PNG con metadatos JSON (para motores de juego) |
| `riv_batch_render` | Renderiza una lista de trabajos (archivos sueltos o globs) a png, gif, apng, webm o sprites en una sola llamada. Aísla los errores por trabajo e incluye un informe de tiempos, pensado para CI |
| `riv_play_state_machine` | Establece o dispara entradas, avanza y devuelve un informe de transiciones de estado (con capturas de fotogramas opcionales) |
| `riv_generate_code` | Código de integración con los nombres reales de artboard, SM y entradas (React / JS / Vue / Svelte / Flutter). `worker: true` (solo JS) dibuja en un Web Worker, así que el arte pesado no bloquea la página |
| `riv_create` | **Crea un `.riv` a partir de una especificación de escena en JSON**: se valida con el runtime oficial y devuelve una vista previa. Admite vértices con manejadores Bézier, easing elástico, degradados, horneado de física, partículas y **presets de movimiento semánticos** (`{"preset":"pop-in","target":"card"}` se expande en el servidor a fotogramas clave ajustados profesionalmente: entradas, salidas, énfasis y bucles ambientales, con `stagger` para los grupos). `generators`, las curvas `smooth`, la transformación `points` y `dots` cubren escenarios sin calcular coordenadas, y `scenePath` lee una especificación grande desde un archivo JSON. También incrusta audio (WAV/MP3/FLAC) que se dispara desde fotogramas de la línea de tiempo o al entrar en un estado de la máquina de estados. AudioAsset y AudioEvent se escriben correctamente, pero solo se reproducen en un runtime de Rive con GPU, no en la vista previa de este servidor |
| `riv_design_tokens` | **Genera tokens de diseño antes de diseñar**: paleta armonizada en OKLCH (con contraste WCAG), pares de degradados, duraciones y roles de easing según Material Motion, y escalas de espaciado, radio y tipografía. Es determinista a partir de un color semilla y un mood |
| `riv_import_svg` | **SVG → formas Bézier de Rive** (exportaciones de Figma o Illustrator, iconos, ilustraciones): vértices cúbicos completos, trazados con varios contornos, degradados, trazos y transformaciones anidadas. Así la IA compone arte profesional en lugar de dibujar con primitivas. Los fragmentos se conectan a riv_create mediante `imports` |
| `riv_asset_search` | Busca entre **unos 200 000 iconos de diseño profesional de Iconify** e importa uno directamente como formas de Rive (requiere red) |
| `riv_lottie_import` | **JSON de Lottie/bodymovin → fragmento de escena de Rive**: da acceso a la gran biblioteca gratuita de LottieFiles, con arte animado profesionalmente y también su coreografía. Incluye transformaciones con fotogramas clave y curvas Bézier exactas (no aproximadas con preajustes), morphing de trazados (fotogramas clave por vértice), capas de forma, nulas y precomp, degradados, trim paths (trazado progresivo) y ventanas de visibilidad. Lo no compatible (capas de texto, máscaras, mattes…) se cuenta y no se descarta en silencio |
| `riv_from_gif` | **GIF animado → .riv editable e interactivo**: convierte el GIF en piezas vectoriales con fotogramas clave, elige un bucle de reposo y añade una reacción al toque, `lookX`/`lookY`, un interruptor para separar las piezas y colores de ViewModel modificables. Compara cada fotograma con el GIF en el runtime oficial; si no puede reproducir el dibujo, lo rechaza y explica el motivo en vez de devolverlo roto. Funciona mejor con animaciones planas de estilo ilustración |
| `riv_decompile` | **.riv → especificación de escena editable**: estudia o remezcla archivos profesionales (trazados Bézier, degradados, solos, trim paths, animaciones con easings con nombre). Los tipos no compatibles se cuentan y no se descartan en silencio |
| `riv_critique` | **Paquete de revisión en una sola llamada que hace visible el movimiento para un VLM**: una tira de fotogramas (de izquierda a derecha), una superposición de onion skin (estelas de movimiento), un informe de movimiento (vector de desplazamiento neto por objeto animado), métricas objetivas (proporción de Bézier, marcas de paleta, distribución de easings), hallazgos de lint y una lista fija de puntuación de 7 ejes, que incluye la coherencia espacial y direccional (¿cada elemento que se mueve avanza hacia el frente de su propio arte?, ¿la perspectiva es coherente?) |
| `riv_edit` | Edición sin pérdidas de archivos `.riv` existentes: establece propiedades, sustituye texto con nombre, elimina subárboles y **añade, reemplaza o elimina fotogramas clave**. Con `scope`, solo se guarda si no cambia ni un píxel fuera de las animaciones, el intervalo o la zona indicados |
| `riv_optimize` | Reduce un `.riv` sin cambiar su salida visual: elimina interpoladores, eventos y pistas vacías sin referencias que quedan de ediciones anteriores, y reduce los fotogramas clave redundantes en tramos estrictamente lineales (Douglas-Peucker, respetando el easing: los segmentos cubic y hold nunca se tocan). Incluye un informe del plan con `dryRun` (`limit` define cuántas entradas se listan) |
| `riv_repair` | Corrige los hallazgos de lint que se pueden arreglar con seguridad, uno por uno. Cada candidato se compara píxel a píxel con el original, y un cambio que altere el render se omite indicando el motivo. Cubre entradas sin usar, easing muerto, referencias rotas e interpoladores sin usar. `dryRun` muestra el plan sin escribir nada. Escribe en `out`; sin `out`, se crea `<nombre>.repaired.riv` junto al origen |
| `riv_export_lottie` | Exporta una animación de un `.riv` a JSON de Lottie. Las características que no se pueden convertir aparecen como `lost`, y las aproximadas como `approximated`. La comparación de píxeles se informa como no verificada |
| `riv_preflight` | Comprueba qué entornos de ejecución pueden usar un `.riv`. Detecta las funciones que usa el archivo y devuelve `ok` / `warn` / `unsupported` / `unknown` para cada destino (web, iOS, Android, Flutter, Unity, React Native). La tabla de compatibilidad solo cubre combinaciones con una fuente documentada; el resto queda como `unknown`. También intenta cargar el archivo en el runtime WASM oficial incluido |
| `riv_extract_assets` | Extrae las imágenes y fuentes incrustadas de un `.riv` |
| `riv_visual_diff` | Diferencia de píxeles entre dos archivos `.riv`, con una imagen de diferencias resaltada. Con `scope`, falla si cambió algo fuera de la parte indicada |
| `riv_ab_compare` | Renderiza dos archivos `.riv` en las mismas condiciones y los combina en un único GIF/APNG, lado a lado o apilados, con etiquetas para la revisión humana. Mientras riv_visual_diff mide una diferencia a nivel de píxel, esta herramienta sirve para comparar a simple vista dos cosas distintas que se reproducen una junto a otra |
| `riv_dump` | Volcado de la estructura binaria de bajo nivel (typeKeys, propiedades y jerarquía) |
| `riv_slice_image` | Recorta partes de un personaje de un PNG mediante polígonos (para el rigging por recortes) |
| `riv_rig_character` | **PNG de personaje → `.riv` con rig completo en una sola llamada** |
| `riv_diff` | Diferencia estructural entre dos archivos `.riv` |
| `riv_studio` | **Studio web local** con interfaz oscura al estilo del editor de Rive: árbol de jerarquía, selección, arrastre y redimensionado en el lienzo, inspector, edición de fotogramas clave en la línea de tiempo, **editor de curvas Bézier** (arrastre de puntos de control, hold, linear y cubic, 10 presets de easing), **vista de grafo de la máquina de estados** (grafo de nodos, detalles de transiciones, estados marcados por lint y resaltado de la reproducción), superposición de **onion skin**, deshacer y rehacer, velocidad de reproducción, exportación en un clic (PNG, APNG, GIF, WebM), vista previa en vivo con hot reload, e interfaz en inglés y japonés. Con `share: true` también se abre una **vista LAN de solo lectura** protegida por una URL con token imposible de adivinar (reproducción, desplazamiento por la línea de tiempo y entradas de la máquina de estados únicamente; el Studio editable sigue en 127.0.0.1) |
| `riv_studio_notes` | Lee el chat de Agent del Studio (con el contexto adjunto automáticamente: selección, artboard, animación y tiempo de reproducción) y devuelve respuestas a él |
| `riv_ui_detect` | **Lee una captura de una interfaz** o, con `svgPath`, un SVG de Figma o Illustrator. Detecta paneles, bloques de texto e imágenes, y devuelve un árbol de elementos anidado con rectángulos, radios de esquina y colores de relleno, además de un PNG de superposición numerado. Cada elemento indica cómo se reconstruiría (`vector-panel` / `vector-shape` / `vector-text` / `raster`) y qué aspecto tiene (`panel` / `text` / `image` / `line`), en campos separados. Trabaja solo con la geometría: no distingue un botón de una tarjeta |
| `riv_ui_prototype` | **De captura a `.riv` animado en una llamada más**: asigna un rol a cada elemento detectado y obtén un prototipo funcional. Los rectángulos vectoriales se usan donde se pueden reconstruir y los recortes de imagen donde no. Cada rol tiene una entrada, y las tarjetas y los botones tienen estado de hover (al pasar el cursor) y de press (al pulsar). El texto se recorta con un matte alfa real cuando el modelo de color lo permite; cuando no, el elemento aparece con un fundido en su sitio en lugar de moverse, y las advertencias lo indican |
| `riv_setup` | **Configuración del entorno en una sola llamada**: instala la skill `rive-design-guidelines` incluida en `.claude/skills/` (proyecto) o en `~/.claude/skills/` (usuario), para que el flujo profesional se active automáticamente. La confirmación llega a través del aviso normal de permisos de herramientas |

### De captura a prototipo animado

![captura a prototipo](docs/media/ui-prototype-demo.gif)

`riv_ui_detect` convierte una captura de interfaz en un árbol de elementos con una superposición numerada. Se asigna un rol a cada elemento y `riv_ui_prototype` genera un `.riv` funcional. Los paneles salen como rectángulos vectoriales editables, las imágenes como recortes, y el texto se recorta con un matte alfa real cuando el modelo de color lo permite. Cuando no lo permite, el elemento aparece con un fundido en su sitio en lugar de moverse, y así se indica. Los límites del detector se midieron y no se dan por supuestos: véase [docs/ui-screenshot-to-prototype.md](docs/ui-screenshot-to-prototype.md).

**Con el origen vectorial disponible, indicar `svgPath` en lugar de `imagePath`** en las mismas dos herramientas. Puede ser el «Copy as SVG» de Figma (clic derecho) o cualquier exportación de Illustrator. En ese caso nada se estima: los rectángulos, los rellenos, los radios de esquina y el árbol padre/hijo se leen directamente del archivo; el arte conserva sus vértices Bézier reales; `<text>` se convierte en texto de Rive editable (con `fonts` se pasan las tipografías propias del diseño, y un bloque cuyos glifos faltan se hornea como imagen en lugar de mostrar cuadros vacíos (tofu), siempre con una advertencia); los datos de `<image>` incrustados pasan a ser un recurso de imagen, y los nombres de capa de Figma llegan como pistas de rol. No se descarga nada por la red, salvo que se active la opción estableciendo `FIGMA_TOKEN`: eso habilita un argumento `figmaUrl` que obtiene un fotograma directamente de la API REST de Figma. Sin esa variable, el argumento devuelve un error y no se hace ninguna petición, y ninguna otra herramienta la lee. El editor de Rive acepta SVG pegados desde 2023. Lo que añaden estas dos llamadas es que no hacen falta ni editor ni persona en el proceso, y que los roles aportan el movimiento (entradas, bucles ambientales y estados de hover y press).

### Ejemplos: recursos profesionales como entrada, movimiento profesional como salida

El pipeline genera de principio a fin cuatro escenas de ejemplo, y cada una se puede reconstruir con `node samples/<name>/build-scene.mjs`:

- [`samples/weather-widget/`](samples/weather-widget/): la animación principal de arriba, una tarjeta de clima de interfaz que pasa de soleado a lluvia (con destello de relámpago) y vuelve a soleado en una única línea de tiempo en bucle. Los iconos de sol, nube y rayo de Twemoji se importan como SVG, los colores salen de `riv_design_tokens`, el movimiento ambiental proviene de los presets y todo queda recortado a la tarjeta.
- [`samples/cosmic-journey/`](samples/cosmic-journey/): **todo el arte está diseñado profesionalmente** (cohete, planeta con anillos, luna, estrellas y cometa de Twemoji, obtenidos como SVG desde npm y convertidos con `riv_import_svg`). Los colores vienen de `riv_design_tokens`, el movimiento de los presets y la composición se corrigió con el ciclo de `riv_critique`.
- [`samples/night-delivery/`](samples/night-delivery/): **remezcla un `.riv` profesional**. El camión oficial de Rive (su arte Bézier dibujado a mano *y* sus pistas de animación de ruedas y carrocería, ajustadas a mano) se extrae con `riv_decompile` y se compone en una nueva escena nocturna con una luna de Twemoji, una carretera que se desplaza y un haz de faros con modo de fusión `screen`.
- [`samples/launch-success/`](samples/launch-success/): SVG hecho a mano, tokens, presets, trazado progresivo con TrimPath, partículas y una máquina de estados de intro a idle.

<p align="center"><img src="samples/cosmic-journey/cosmic.gif" width="420" alt="Cosmic Journey: todo el arte importado desde SVG diseñados profesionalmente"><br><img src="samples/night-delivery/delivery.gif" width="420" alt="Night Delivery: un .riv profesional descompuesto y remezclado"></p>

Arte de Twemoji © Twitter/X y colaboradores, [CC-BY 4.0](https://creativecommons.org/licenses/by/4.0/). El arte del camión procede de los archivos de ejemplo oficiales de Rive.

### Orientación sobre la calidad del diseño

La salida de `riv_create` puede acabar en formas planas con aspecto de «relleno de IA» si el cliente improvisa la especificación de la escena. El servidor incorpora la calidad en su propia estructura. El flujo recomendado para cualquier escena no trivial es:

1. `riv_design_tokens` → usar solo la paleta, los degradados, las duraciones y los easings que devuelve (nunca inventar hexadecimales sueltos ni tiempos improvisados)
2. `riv_create` con `presets` de movimiento en lugar de fotogramas clave escritos a mano, siempre que exista un preset adecuado
3. `riv_critique` → revisar los fotogramas, puntuar la lista de 7 ejes, corregir todo lo que quede por debajo de 4 y volver a ejecutar (al menos dos veces)

El mismo flujo, junto con las reglas de oficio para escribir a mano (curvas Bézier, semántica del easing y rigging), se ofrece como prompt MCP `rive-design-guidelines`. También incluye recetas numéricas (tokens de espaciado y de tiempo, reglas de composición y de capas, antipatrones que evitar) repartidas en 6 secciones. Para los clientes sin soporte de prompts MCP, se distribuye como archivo de skill portable en [`skills/rive-design-guidelines/SKILL.md`](skills/rive-design-guidelines/SKILL.md).

## Inicio rápido

**Plugin para Claude Code (recomendado)**: con una sola instalación se obtienen el servidor MCP, la skill de directrices de diseño y el agente `rive-designer`:

```
/plugin marketplace add ODU33104/rive-mcp
/plugin install rive-mcp@rive-tools
```

También se puede instalar desde npm:

```bash
# Register with Claude Code (user scope = available in every project)
claude mcp add --scope user rive -- npx -y rive-mcp-server
```

O instálalo primero de forma global:

```bash
npm install -g rive-mcp-server
claude mcp add --scope user rive -- rive-mcp
```

También se puede ejecutar desde el código fuente:

```bash
git clone https://github.com/ODU33104/rive-mcp.git
cd rive-mcp
npm install
npm run build
claude mcp add --scope user rive -- node /absolute/path/to/rive-mcp/dist/index.js
```

Para comprobar el registro, ejecuta `claude mcp list`: `rive` debe aparecer como Connected. Reinicia Claude Code después de registrarlo y pide que ejecute `riv_list` sobre una carpeta para confirmar que las herramientas responden.

Se detecta automáticamente un navegador basado en Chromium en este orden (no hace falta instalar nada si ya hay Chrome o Edge):

1. Variable de entorno `RIVE_MCP_CHROME` (ruta al ejecutable de Chrome o Edge)
2. Caché de navegadores de Playwright
3. Chrome instalado → Edge

Requiere Node.js 20 o superior y un navegador basado en Chromium (Chrome, Edge o Chromium). Si no se detecta ninguno, hay que establecer la variable de entorno `RIVE_MCP_CHROME` con la ruta del ejecutable.

Las rutas relativas en los argumentos de las herramientas se resuelven respecto al directorio de trabajo en el que se inició el servidor MCP. Si tienes dudas, usa rutas absolutas.

## Vista previa en el chat y perfiles de herramientas

`riv_preview` abre un reproductor dentro del chat si el cliente admite [MCP Apps](https://modelcontextprotocol.io/extensions/apps/overview): reproducir, recorrer el tiempo, cambiar entradas y valores de ViewModel, y tocar el dibujo. `riv_create`, `riv_quick_create` y `riv_critique` muestran sus resultados en el mismo reproductor. Los demás clientes reciben texto y una imagen fija, como antes. El reproductor no carga nada de la red.

Las definiciones de herramientas ocupan contexto del modelo en cada petición. `RIVE_MCP_PROFILE` expone solo las necesarias:

| Perfil | Herramientas | Para |
|---|---|---|
| `full` (por defecto) | 42 | Todo |
| `creator` | 30 | Crear, importar recursos, exportar, el Studio |
| `ci` | 13 | Comprobaciones y comparaciones; nada que reescriba un `.riv` |
| `core` | 8 | Crear, editar, renderizar, previsualizar, criticar, lint. Menos de 4.000 tokens de definiciones |

Por ejemplo: `claude mcp add --scope user -e RIVE_MCP_PROFILE=core rive -- npx -y rive-mcp-server`. `RIVE_MCP_UI=off` desactiva el reproductor en el chat y `on` lo fuerza.

El mismo reproductor existe como extensión de VS Code que abre archivos `.riv` y muestra qué está roto en ellos. Se compila desde [vscode/](vscode/README.md).

## El Studio: colaboración humano ⇄ IA

`riv_studio` abre una página web local en la que una persona puede inspeccionar, editar directamente y pedir cambios sobre lo que construyó la IA (incluye guía de primer uso; interfaz en inglés y japonés):

1. **Que la IA construya**: «crear un riv de una pelota que rebota y abrirlo con riv_studio»
2. **Retocarlo**: hacer clic y arrastrar objetos en el lienzo, y ajustar números y colores en el inspector (se aplica en vivo)
3. **Pedir cambios a la IA**: escribir los cambios más grandes en el panel **Agent** e indicar después en el chat «revisar las notas del Studio»
4. Cuando la IA edita el archivo, el navegador se actualiza al instante con hot reload, y la IA escribe en el mismo chat qué cambió

También funciona sin JSON de escena: cualquier `.riv` se puede editar propiedad por propiedad a través de la jerarquía y el inspector.

![Vista previa de la animación renderizada en el Studio](docs/media/studio-anim-preview-v05.gif)

### Recorrido por las funciones

**Con la disposición del editor oficial**: el Studio sigue el modelo de funcionamiento del editor oficial de Rive, con un selector de modo **Design / Animate**, un panel de Jerarquía con `Expand All` / `Collapse All` / `Deep Expand` / `Deep Collapse` en el clic derecho y un filtro por nombre, los acordeones `Data / Assets / Animations / Agent` en la parte inferior del panel izquierdo, y una barra de estado `Console / Problems / Changes` en la parte más baja. Problems usa las mismas comprobaciones estáticas que `riv_lint`, y al hacer clic en un hallazgo se salta a él en el grafo de la máquina de estados.

**Las claves se crean donde se espera**: en el modo Animate, cada fila animable del inspector muestra un botón de clave en forma de rombo con tres estados: vacío (sin pista), azul con borde (animado, pero sin clave bajo el cabezal de reproducción) y azul relleno (con clave en ese punto). Un clic añade o quita la clave en el cabezal. La dope sheet inferior sirve para leer y reordenar lo que ya existe.

**Varios artboards e instantáneas**: cambio entre los artboards de un archivo mediante una barra de pestañas, y guardado, restauración o borrado de instantáneas con nombre de las ediciones, con un historial aparte del de deshacer y rehacer.

![Pestañas de artboards e instantáneas](docs/media/studio-artboards-v05-en.jpg)

**Línea de tiempo / dope sheet**: fotogramas clave por pista, con control de posición, zoom y velocidad de reproducción. La selección se hace con rectángulo o con Mayús + clic entre pistas. Un conjunto de fotogramas clave se arrastra en bloque, y copiar y pegar con Ctrl+C/V se ancla en el cabezal de reproducción (las curvas se conservan).

![Línea de tiempo](docs/media/studio-timeline-v05-en.jpg)

![Selección múltiple en la dope sheet](docs/media/studio-dopesheet-v05-en.jpg)

**Editor de curvas Bézier**: se elige un tramo entre dos fotogramas clave, se arrastran los puntos de control o se aplica uno de los 10 presets de easing. Cualquier tramo puede cambiar entre hold / linear / cubic.

![Editor de curvas](docs/media/studio-curve-v05-en.jpg)

**Vista de grafo de la máquina de estados**: capas, estados y transiciones como grafo de nodos. Al hacer clic en una transición se ven su duración, exitTime y condiciones. Está integrada con el lint: los estados inalcanzables aparecen en rojo, las autotransiciones incondicionales en amarillo, y el estado activo se ilumina durante la reproducción.

![Grafo de la máquina de estados](docs/media/studio-smgraph-v05-en.jpg)

**Área de pruebas de la máquina de estados**: cambiar entradas booleanas y disparar triggers desde el navegador para ver cómo ocurren las transiciones.

![Entradas de la máquina de estados](docs/media/studio-sm-inputs-v05-en.jpg)

**Onion skin**: superpone en transparencia los fotogramas vecinos (de 0 a 5), con opacidad según la distancia, para revisar de un vistazo las trayectorias del movimiento.

![Onion skin](docs/media/studio-onion-v05-en.jpg)

**Edición directa**: se selecciona en la jerarquía o en el lienzo, y después se editan posición, rotación, escala, colores y texto en el inspector, con deshacer y rehacer.

![Edición en el inspector](docs/media/studio-edit-v05-en.jpg)

**Superposición de huesos y posado**: el esqueleto de huesos se ve sobre el lienzo y sigue al cabezal de reproducción. Al desplazarse, reproducir o pausar, siempre se muestra la pose que calcula el runtime. Con la animación en pausa se arrastra un hueso para rotarlo (FK), y la pose actual se hornea en un fotograma clave.

![Superposición de huesos](docs/media/studio-bones-v05-en.jpg)

**Chat de Agent**: una conversación en los dos sentidos, no un buzón de sugerencias. El mensaje se envía con la selección, el artboard, la animación y el tiempo del cabezal actuales adjuntos. La IA lo recoge mediante `riv_studio_notes` y publica el resultado en el mismo hilo, de modo que se ve qué ha cambiado sin salir del Studio.

![Chat de Agent](docs/media/studio-agent-chat-v05-en.jpg)

## Exportación en un clic

Con un clic en PNG, APNG, GIF o WebM de la barra del Studio se renderiza en el momento la animación actual. Para una exportación rápida de vista previa no hace falta pasar por MCP.

![Panel de exportación](docs/media/studio-export-v05-en.jpg)

## Animación de personajes

Convierte un único PNG de personaje en un `.riv` con movimiento natural:

- `riv_slice_image` recorta orejas, cola, etc. mediante polígonos, y `riv_rig_character` monta el rig completo en una sola llamada: grupos de pivote, una malla de cabeza de 2 huesos sin costuras para inclinar la cabeza, parpadeo vectorial de párpados, animaciones idle y happy, y un trigger `happy`
- O bien se compone a mano con `riv_create`: incrustación de imágenes, mallas de rejilla con fotogramas clave por vértice, cadenas de huesos con skinning ponderado por distancia y restricciones IK

## Ejemplos de prompts

Ejemplos para un repositorio clonado. Con la versión de npm, el ejemplo está en el paquete, en `<npm root -g>/rive-mcp-server/samples/` (instalación global), o bien se usa la ruta de un archivo `.riv` propio.

- Listar los archivos riv de `samples/` e inspeccionar vehicles.riv
- Renderizar la animación `curves` como GIF
- Crear un riv de nieve cayendo sobre un cielo nocturno y abrirlo en el studio
- Hacer el rig de `characters/cat.png`: que las orejas y la cola se muevan, y que parezca contento al hacer clic
- Revisar las notas del studio *(después de escribir los comentarios en la interfaz del Studio)*
- Escribir el código de integración en React para este archivo

## Desarrollo

```bash
npm run build      # vendor runtime assets + tsc
npm run test:e2e   # spawns the real server, calls the tools over JSON-RPC
```

`docs/riv-format.md` documenta el conocimiento obtenido por ingeniería inversa del formato binario `.riv` que usa el escritor (typeKeys y propertyKeys resueltos a partir de las definiciones de tipos oficiales de `rive-runtime`, incorporadas en `vendor/rive-defs/defs.json`).

<a id="limitations"></a>

## Benchmark

[benchmark/](https://github.com/ODU33104/rive-mcp/tree/main/benchmark) pasa archivos y escenas rotos por rive-mcp, el runtime web oficial y la CLI oficial. Allí están los casos, los criterios, los resultados sin procesar y también la primera ejecución, que salió peor. Un solo comando lo repite todo.

## Limitaciones

- Los text runs no se enumeran en la API del runtime (el acceso por nombre sí funciona)
- La salida GIF no tiene transparencia (se compone sobre un color de fondo)
- El renderizador de vista previa Canvas2D puede mostrar costuras de malla que no existen en el archivo (WebGL y Skia las renderizan limpias)
- `fill.feather`/`stroke.feather` (desenfoque vectorial) se escribe bien en el `.riv`, pero el pipeline de vista previa Canvas2D de este servidor no lo renderiza. Solo lo admite un Rive Renderer con GPU
- No se generan scripts en Luau ni el motor de Layout (la especificación del runtime todavía está en evolución)
- La detección sobre capturas (`riv_ui_detect`) es sensible a cambios pequeños de píxeles: una recodificación PNG sin pérdidas da el mismo resultado, pero un ruido de ±2 en RGB vuelve a clasificar la mayoría de los paneles vectoriales y puede casi triplicar el número de elementos. Cada relleno plano se renderiza de prueba contra la captura antes de entregarse, así que lo que sobrevive está medido y coincide. El precio es que, en páginas con muchas fotos, la fidelidad gana a la editabilidad: la mayoría de los elementos vuelven como recortes que solo se desvanecen. Véanse [docs/ui-screenshot-to-prototype.md](docs/ui-screenshot-to-prototype.md) para las cifras medidas y el resto de límites

## Acceso a archivos

Cada ruta que usa una herramienta, para leer o para escribir, debe resolverse dentro de una carpeta permitida. Por defecto es el directorio de trabajo del servidor (la carpeta personal del usuario, si el servidor se inicia con `/` como directorio de trabajo). Las rutas que salen de él mediante `..`, una ruta absoluta o un enlace simbólico se rechazan. Para permitir otras carpetas, define `RIVE_MCP_ROOTS` con una lista separada por `:` (`;` en Windows), por ejemplo `claude mcp add --scope user -e RIVE_MCP_ROOTS=/Users/me/designs rive -- npx -y rive-mcp-server`. Al definirla se reemplaza el valor por defecto, así que, si todavía se necesita el directorio de trabajo, hay que incluirlo.

<a id="network-access"></a>

## Acceso a la red

El servidor se ejecuta en local. Solo hace peticiones al exterior en estos casos:

- `riv_asset_search`: la API de Iconify (`api.iconify.design`)
- `figmaUrl` en `riv_ui_detect` / `riv_ui_prototype`: la API REST de Figma (`api.figma.com`), y solo si `FIGMA_TOKEN` está definido en el entorno del servidor. Sin esa variable no se hace ninguna petición
- `riv_studio` con `share: true`: una vista de solo lectura que otros dispositivos de la misma LAN pueden abrir. Es tráfico entrante, no una llamada al exterior
- La primera ejecución de `npx -y rive-mcp-server` descarga el paquete desde npm

## Preguntas frecuentes

### ¿En qué se diferencia del MCP oficial de Rive?

El servidor MCP de Rive forma parte de su editor de escritorio para Windows y macOS. La aplicación tiene que estar abierta, y la IA edita el archivo que tengas abierto allí. rive-mcp trabaja directamente sobre archivos `.riv`, sin el editor, y los renderiza para que la IA pueda revisar el resultado. Si ya diseñas en el editor, usa el oficial. La CLI oficial de Rive genera archivos a partir de su propio formato de texto (RML) y funciona sin abrir el editor. rive-mcp abre los archivos `.riv` que ya tienes, los edita y devuelve a la IA las imágenes renderizadas, así que encaja cuando quieres modificar un archivo terminado.

### ¿Puede convertir SVG a Rive?

Sí. `riv_import_svg` convierte las rutas, los degradados y los trazos de un SVG en formas de Rive, y después puedes pedirle que añada movimiento. Los grupos del SVG se aplanan.

### ¿Puede convertir Lottie a Rive, o Rive a Lottie?

Las dos cosas. `riv_lottie_import` importa las formas y los fotogramas clave de un archivo JSON de Lottie, pero no las capas de texto, las máscaras ni los mattes. `riv_export_lottie` hace el proceso inverso y muestra una lista de lo que no se pudo convertir.

### ¿Con qué aplicaciones de IA funciona?

Con cualquier cliente MCP que pueda iniciar un servidor en tu ordenador. Los comandos de instalación son para Claude Code, y también se ha usado con Codex. En otros clientes, registra `npx -y rive-mcp-server` como comando.

### ¿Es gratis para trabajos comerciales?

Sí. Los archivos `.riv` y el código que genera son tuyos para usarlos y venderlos. rive-mcp en sí no es código abierto, así que modificarlo o redistribuirlo requiere permiso por escrito. Tu aplicación de IA puede tener su propio coste.

### ¿Se suben mis archivos a algún sitio?

rive-mcp los lee y los renderiza en tu ordenador, y no los sube. Solo se conecta a internet para algunas cosas, como buscar iconos o leer una URL de Figma que le des. Lo que tu aplicación de IA envía a su modelo depende de esa aplicación.

### ¿Dónde puedo reproducir los archivos?

En las aplicaciones y los sitios que usan los runtimes oficiales de Rive. `riv_preflight` comprueba un archivo para web, iOS, Android, Flutter, Unity y React Native, y responde `unknown` cuando la documentación de Rive no lo indica.

### ¿Puedo probarlo antes de instalarlo?

Sí. En la web está Studio, el editor visual, que se ejecuta en el navegador con una animación terminada abierta. Para chatear con una IA hace falta la versión instalada.

## License

**FSL-1.1-MIT** (Functional Source License 1.1, MIT Future License) — Fair Source.
Use, copy, modify and redistribute freely, including commercially, for any purpose
other than a competing product or service. The `.riv` files and code it generates
are yours without restriction. Each version becomes available under the MIT
license two years after release. See [LICENSE](./LICENSE) for the exact terms and
[CONTRIBUTING.md](./CONTRIBUTING.md) to contribute, and [NOTICE.md](./NOTICE.md) for
provenance. Bundled third-party components:
Inter font (OFL 1.1), Rive runtime & type definitions (MIT, © Rive, Inc.).

*Translation of this section is pending; the English README is authoritative.
rive-mcp is an unofficial tool and is not affiliated with or endorsed by Rive, Inc.*
