# rive-mcp

**Crie, edite, inspecione, renderize e pré-visualize ao vivo animações Rive (`.riv`) a partir do Claude, sem editor Rive e sem assinatura. O servidor roda na sua máquina; as poucas chamadas externas estão listadas em [Acesso à rede](#network-access).**

|  | MCP oficial da Rive | CLI oficial da Rive | Geradores de imagem para mascote | **rive-mcp** |
|---|---|---|---|---|
| Precisa do editor aberto | Sim (desktop) | Não | Não | **Não** |
| Cria `.riv` do zero | No editor | A partir de texto RML | A partir de uma imagem | **A partir de uma especificação de cena em JSON** |
| Edita arquivos `.riv` existentes | O arquivo aberto | Não | Não | **Sim, sem perdas** |
| Renderiza prévias para a IA conferir | — | Capturas de tela | — | **Quadros, GIF/APNG/vídeo, pacote de crítica** |
| Lint / reparo / checagem por runtime | — | Testes | — | **Sim** |
| Studio local com chat entre pessoa e IA | O próprio editor | — | — | **Sim** |
| Licença | Plano da Rive | Plano da Rive | Planos pagos | **FSL-1.1-MIT (Fair Source; cada versão vira MIT após 2 anos)** |

Roteiro: [docs/ROADMAP.md](./docs/ROADMAP.md). Para verificar arquivos `.riv` na CI, use a [GitHub Action](./docs/github-action.md) ou a aba Verify do Studio local.

🌐 [English](./README.md) | [日本語](./README.ja.md) | [简体中文](./README.zh-CN.md) | [한국어](./README.ko.md) | [Español](./README.es.md) | [Français](./README.fr.md) | [Deutsch](./README.de.md) | **Português (Brasil)**

**Site: [rive-mcp.pages.dev](https://rive-mcp.pages.dev)**

[![rive-mcp on Glama](https://glama.ai/mcp/servers/ODU33104/rive-mcp/badges/score.svg)](https://glama.ai/mcp/servers/ODU33104/rive-mcp)

Tudo o que se move na página é um arquivo `.riv` feito com rive-mcp. Dá para abrir a baleia no Studio ali mesmo e editá-la sem instalar nada.

<p align="center"><a href="https://rive-mcp.pages.dev"><img src="docs/media/site-hero.gif" width="720" alt="O site do rive-mcp: uma baleia feita com rive-mcp nada por um recife"></a></p>

## Crie com v0.15

Escolha entre 70 modelos vetoriais editáveis, ajuste cor, tema, velocidade e tamanho, teste entradas de estado e baixe um .riv validado. Studio local dispensa cliente MCP. Os comandos usam o pacote publicado no npm.

```bash
npx -y rive-mcp-server setup   # verifica o ambiente e instala o Chromium só se nenhum navegador for encontrado
npx -y rive-mcp-server studio
```

Abra a URL privada, escolha Modelos e siga o guia de três etapas. Sem API de IA externa nem sobrescrita do projeto ativo.

<p align="center"><img src="docs/media/gallery-demo.gif" width="640" alt="Template gallery: change color and theme, then download a validated .riv"></p>

[Prévias reais e demonstração](https://github.com/ODU33104/rive-mcp/actions/workflows/first-experience.yml) · [Verificações e limitações](docs/v0.13-first-experience.md)

rive-mcp é um servidor MCP (Model Context Protocol) gratuito que dá ao Claude (ou a qualquer cliente MCP) controle total sobre arquivos `.riv`. Diferente do MCP oficial da Rive, que exige o editor aberto, ou dos servidores pagos de terceiros, ele funciona apenas com um arquivo `.riv`. Também consegue **criar arquivos `.riv` do zero**, serializando diretamente o formato binário.

A renderização usa o **runtime oficial da Rive** (`@rive-app/canvas-advanced`, em WASM) dentro de um Chromium headless, então as pré-visualizações seguem a saída do runtime, exceto pelas diferenças do Canvas2D listadas em [Limitações](#limitations).

![Captura de tela do Studio](docs/media/studio-overview-v05-en.jpg)

<p align="center"><img src="docs/media/showcase-weather.gif" width="380" alt="Widget de clima montado pelo pipeline tokens → pro-assets → presets → critique (arte: Twemoji)"></p>
<p align="center"><i>Esta animação foi gerada inteiramente pelo <code>riv_create</code>, sem o editor da Rive.</i></p>

## Destaques

- **Geração de `.riv` a partir de JSON**: formas, gradientes, PNGs embutidos, texto (inclusive texto em caminho), ossos com skinning, IK, deformação de mesh, animação por keyframes com easing, máquinas de estados com múltiplas camadas, listeners, eventos, physics baking, partículas e áudio embutido (WAV/MP3/FLAC) disparado pela timeline ou por uma máquina de estados
- **Cenários com poucas linhas**: os `generators` na spec da cena desenham cardumes de peixes, grupos em órbita, galhos balançando, tentáculos e bolhas subindo a partir de uma seed, em loops sem emenda. `"smooth": true` desenha uma curva que passa pelos pontos listados, uma trilha `points` transforma um contorno em outro, e `dots` coloca centenas de pequenos pontos em uma forma
- **Qualidade profissional por construção**: 28 presets semânticos de movimento (`pop-in`, `rise-in` com stagger, `breathing`, `stagger-in`, `parallax-drift`, `shimmer` e outros), com amplitudes e easings ajustados profissionalmente, um gerador de design tokens em OKLCH (`riv_design_tokens`), regras de lint de qualidade de movimento (movimento linear e robótico, teleporte, falta de stagger) e um ciclo de crítica em uma só chamada (`riv_critique`: frames, métricas objetivas e checklist de pontuação)
- **Pipeline de arte vetorial real**: importação de SVG (Figma, Illustrator, Iconify, ou conjuntos de SVG do npm, como `@twemoji/svg`, quando estiver offline) como caminhos bézier reais (`riv_import_svg`, `riv_asset_search`); descompilação de arquivos `.riv` existentes em specs editáveis, **incluindo gradientes, modos de mesclagem e trilhas de animação ajustadas à mão** (`riv_decompile`); além de trim paths (efeito draw-on), máscaras de recorte, modos de mesclagem (sombras com `multiply`, brilhos com `screen`), movimento seguindo caminho, solos e alças bézier desacopladas na spec da cena
- **Efeitos de preenchimento e composição**: traços internos ou externos, linhas tracejadas, gradientes angulares, imagens como preenchimento ou traço, mesclagem aditiva, máscaras de camada com bordas suaves e cache bitmap para artes pesadas, tudo pela spec da cena. A prévia local não desenha máscaras de camada nem a força parcial da mesclagem aditiva, e o `riv_create` avisa quando você usa esses recursos
- **Edição sem perdas de `.riv` existentes**: altere qualquer propriedade, troque textos, remova subárvores (as referências são remapeadas automaticamente)
- **Studio web local**: interface de três painéis no estilo do editor da Rive (hierarquia / canvas com seleção por clique e arrastar / inspetor / timeline), com hot reload; as edições são aplicadas na hora. Inclui também um **editor de curvas bézier** para ajustar à mão o easing dos keyframes (arrastar pontos de controle, alternar entre hold, linear e cubic, 10 presets de um clique), uma **visualização em grafo da máquina de estados** (grafo de nós com camadas, estados e transições, com achados do lint e destaque do estado durante a reprodução) e uma sobreposição de **onion skin** (de 0 a 5 frames ao redor) para conferir o movimento de relance
- **O Studio continua crescendo**: troca de imagens de assets embutidos por arrastar e soltar (troca sem perdas), abas para vários artboards, salvar, restaurar e excluir snapshots nomeados, seleção múltipla no dope sheet por marquee ou Shift+clique, com arrastar em grupo e copiar e colar com Ctrl+C/V, e uma sobreposição de ossos com posing FK por arrastar, que é gravada direto como keyframe
- **Ciclo humano ⇄ IA**: um **Agent chat** de duas vias no Studio. Você digita o feedback (junto com a seleção, o artboard, a animação e o tempo atuais), a IA lê isso por meio de `riv_studio_notes`, corrige o arquivo e responde na mesma conversa; o navegador é atualizado na hora
- **Rig automático de personagens**: uma chamada transforma um PNG de personagem em um `.riv` com rig, com partes recortadas, mesh da cabeça com skinning por ossos, piscar de olhos, animações idle e happy e uma máquina de estados
- **Data binding e ferramentas de pipeline**: o `riv_inspect` decodifica definições de ViewModel, instâncias (com os valores resolvidos), enums, converters e as ligações de bind, uma inspeção de data binding que poucas ferramentas oferecem ainda; o `riv_batch_render` exporta muitos arquivos em muitos formatos com uma só chamada, com suporte a glob, feito para CI; e o `riv_ab_compare` monta dois arquivos lado a lado em um único GIF/APNG com rótulos, para revisão de design
- **Verificar e reparar antes de publicar** — `riv_preflight` informa, por runtime (web, iOS, Android, Flutter, Unity, React Native), o que uma tabela com fonte documentada consegue confirmar e marca o resto como `unknown`; `riv_repair` corrige os avisos de lint um a um e ignora qualquer mudança que altere a renderização; `riv_export_lottie` lista o que se perde ou é aproximado
- **Testado de ponta a ponta**: `test/e2e.mjs` inicia o servidor e chama suas ferramentas por JSON-RPC em `samples/vehicles.riv`; os arquivos gerados são carregados, renderizados e controlados pela máquina de estados pelo runtime oficial nesses testes

## Modelos em detalhes

A animação dos 50 modelos sem personagem é calculada a partir de um modelo de mola e gravada em keyframes cuja velocidade é contínua entre os segmentos. Medido no runtime real a 240 Hz, nenhum deles apresenta quebra de velocidade, as junções dos loops ficam abaixo de 0.5% em valor, e os modelos controlados por número (anel e barra de progresso, indicador de bateria, velocímetro) seguem a entrada exatamente em cada inteiro de 0 a 100. A medição cobre apenas posição, rotação e escala; os modelos de personagem ainda não estão incluídos.

Para guardar sua própria cena como modelo, envie-a ao `riv_quick_create` com `scene` e `register: {"id": "my-hero-card", "label": "Hero card"}`. Os ids devem começar com `my-`, usar apenas letras minúsculas, dígitos e hífens, e ter no máximo 40 caracteres. Ids integrados não podem ser reutilizados, e um id já existente é recusado, a menos que você defina `overwrite: true`. Cada modelo é salvo como um arquivo JSON na pasta indicada por `RIVE_MCP_TEMPLATES_DIR` (padrão `~/.rive-mcp/templates`) e depois pode ser usado com `template: "my-hero-card"`. Modelos personalizados não podem conter texto nem imagens, e os modelos registrados aparecem na galeria do Studio na categoria "custom".

Para combinar modelos integrados em um único arquivo, passe `compose` para `riv_quick_create` com de 2 a 4 modelos. Cada item aceita sua própria personalização e um `name` opcional, e cada um é gravado como um artboard separado no mesmo .riv. Personalização no nível superior não pode ser combinada com `compose`. Na galeria do Studio, favoritos e predefinições podem ser exportados para `rive-mcp-gallery-settings.json` e importados de volta; valores inválidos e chaves duplicadas são rejeitados, predefinições válidas existentes são mantidas e os conflitos são informados. No modo Animate, com keyframes selecionados, as setas Esquerda e Direita os movem 1 quadro, e Shift+Esquerda e Shift+Direita os movem 10 quadros.

## Ferramentas (42)

| Ferramenta | O que faz |
|---|---|
| `riv_quick_create` | Cria e valida modelos; prévia ou gravação .riv. `batch` com `outDir` gera vários modelos em uma só chamada e retorna uma folha de contatos |
| `riv_doctor` | Diagnostica Node, navegador, WASM, portas e renderização. |
| `riv_list` | Encontra arquivos `.riv` recursivamente (tamanho, versão do formato) |
| `riv_inspect` | Metadados completos: artboards, animações (duração/fps/loop), máquinas de estados e inputs, além da estrutura de data binding (definições de ViewModel, instâncias com valores resolvidos, enums, converters e bind), quando o arquivo a utiliza |
| `riv_verify` | Verifica uma máquina de estados: explora combinações de entradas (limitado, com semente fixa) e salva os estados alcançados, quadros representativos e um relatório HTML/JSON. CLI: `rive-mcp verify <file.riv>` (código de saída 0/1 para CI) |
| `riv_contract` | Gera código tipado a partir das definições de ViewModel e entradas e detecta mudanças incompatíveis entre versões. CLI: `rive-mcp contract <file.riv> [--check baseline.json]`. Veja [docs/contract.md](./docs/contract.md) |
| `riv_lint` | Diagnóstico estático: referências quebradas, assets embutidos grandes demais, estados inalcançáveis na máquina de estados, autotransições incondicionais (risco de loop infinito), inputs não usados, easing descartado silenciosamente no último keyframe de uma trilha, **regras de qualidade de movimento** (movimento todo linear e "robótico", objetos que teleportam, falta de stagger, escala unilateral) |
| `riv_perf` | Reproduz um arquivo no navegador headless e informa fps, tempo de JavaScript por frame, curvas e chamadas de desenho, além das formas recriadas a cada frame. Os números são estimativas para a máquina em uso |
| `riv_preview` | Reproduz um `.riv` dentro do chat, com controle de tempo, entradas e valores de ViewModel (clientes com suporte a MCP Apps). Os demais recebem um resumo em texto e uma imagem estática |
| `riv_render_frame` | Renderiza qualquer momento em PNG (imagem inline e arquivo) |
| `riv_render_gif` | Transforma uma animação em GIF de pré-visualização |
| `riv_render_apng` | Exportação de APNG animado: cor de 24 bits com transparência alfa (funciona no GitHub) |
| `riv_render_video` | Grava uma animação ou uma máquina de estados em vídeo WebM |
| `riv_render_sprites` | Sprite sheet em PNG + metadados em JSON (para game engines) |
| `riv_batch_render` | Renderiza uma lista de jobs (arquivos isolados ou globs) em png/gif/apng/webm/sprites em uma única chamada; cada job tem isolamento de erro próprio e há um relatório de tempo, feito para CI |
| `riv_play_state_machine` | Define inputs, dispara, avança e gera um relatório das transições de estado (+ capturas de frame opcionais) |
| `riv_generate_code` | Código de integração com os nomes reais de artboard, máquina de estados e inputs (React / JS / Vue / Svelte / Flutter). `worker: true` (somente JS) desenha em um Web Worker, então artes pesadas não travam a página |
| `riv_create` | **Cria um `.riv` a partir de uma spec de cena em JSON**: validado pelo runtime oficial, retorna uma pré-visualização. Aceita vértices com alças bézier, easing elástico, gradientes, physics baking, partículas e **presets semânticos de movimento** (`{"preset":"pop-in","target":"card"}` é expandido no servidor em keyframes com ajuste profissional: entradas, saídas, ênfases e loops ambientes, com `stagger` para grupos). `generators`, curvas `smooth`, morphing de `points` e `dots` cobrem cenários sem calcular coordenadas, e `scenePath` lê uma spec grande de um arquivo JSON. Também embute áudio (WAV/MP3/FLAC) disparado por frames da timeline ou pela entrada em um estado da máquina de estados. Os AudioAsset e AudioEvent são gravados corretamente, mas só tocam em um runtime Rive com GPU, e não na pré-visualização deste servidor |
| `riv_design_tokens` | **Gera design tokens antes da criação**: paleta harmonizada em OKLCH (com contraste WCAG), pares de gradiente, durações e papéis de easing do Material Motion, escalas de espaçamento, raio e tipografia; determinístico a partir de uma cor-semente e um mood |
| `riv_import_svg` | **SVG → formas bézier do Rive** (exportações do Figma/Illustrator, ícones, ilustrações): vértices cúbicos completos, caminhos com múltiplos contornos, gradientes, traços, transformações aninhadas. Assim a IA monta arte profissional em vez de desenhar com primitivas. Os fragmentos entram no riv_create via imports |
| `riv_asset_search` | Busca entre os **cerca de 200 mil ícones de design profissional do Iconify** e importa um deles diretamente como formas do Rive (requer rede) |
| `riv_lottie_import` | **JSON Lottie/bodymovin → fragmento de cena do Rive**: traz a enorme biblioteca de assets gratuitos da LottieFiles, animados profissionalmente, tanto *arte* quanto *coreografia*: transformações com keyframes e curvas bézier de easing exatas (não aproximadas por predefinições), morphing de caminhos (keyframes por vértice), camadas de shape, null e precomp, gradientes, efeito trim-path de desenho, janelas de visibilidade. Trechos sem suporte (camadas de texto, máscaras, mattes…) são contados, não descartados em silêncio |
| `riv_from_gif` | **GIF animado → .riv editável e interativo**: transforma o GIF em peças vetoriais com keyframes, escolhe um loop de repouso e adiciona uma reação ao toque, `lookX`/`lookY`, uma chave que separa as peças e cores de ViewModel que podem ser trocadas. Cada quadro é comparado com o GIF no runtime oficial; se o desenho não puder ser reproduzido, a ferramenta recusa e explica o motivo em vez de devolver algo quebrado. Funciona melhor com animações chapadas, em estilo cartoon |
| `riv_decompile` | **.riv → spec de cena editável**: estude ou remixe arquivos profissionais (caminhos bézier, gradientes, solos, trim paths, animações com easings nomeados); tipos sem suporte são contados, não descartados em silêncio |
| `riv_critique` | **Pacote de revisão em uma chamada que torna o movimento visível para um VLM**: um filmstrip (frames da esquerda para a direita), uma sobreposição de onion skin (rastros de movimento), um relatório de movimento (vetor de deslocamento líquido por objeto animado), métricas objetivas (razão bézier, flags de paleta, distribuição de easings), achados do lint e uma checklist fixa de pontuação em 7 eixos, incluindo coerência espacial e direcional (cada objeto em movimento avança na direção da frente da sua arte? a perspectiva é consistente?) |
| `riv_edit` | Edição sem perdas de arquivos `.riv` existentes: define propriedades, troca textos nomeados, remove subárvores, **adiciona, substitui e remove keyframes**. Com `scope`, só grava se nenhum pixel mudar fora das animações, do intervalo ou da área indicados |
| `riv_optimize` | Reduz um `.riv` sem alterar a saída visual: remove interpoladores, eventos e trilhas vazias sem referência que sobraram de edições anteriores, e afina keyframes redundantes em trechos estritamente lineares (Douglas-Peucker, seguro para easing: segmentos cubic e hold nunca são tocados), com um relatório do plano via dryRun (`limit` define quantas entradas são listadas) |
| `riv_repair` | Corrige os achados de lint que podem ser consertados com segurança, uma mudança de cada vez. Cada candidato é comparado pixel a pixel com o original, e uma mudança que altere a renderização é ignorada, com o motivo informado. Cobre entradas não usadas, easing morto, referências quebradas e interpoladores não usados. `dryRun` mostra o plano sem gravar nada. Grava em `out`; sem `out`, `<nome>.repaired.riv` é criado ao lado da origem |
| `riv_export_lottie` | Exporta uma animação de um `.riv` para JSON do Lottie. Recursos que não podem ser convertidos aparecem em `lost` e os aproximados em `approximated`. A comparação de pixels é informada como não verificada |
| `riv_preflight` | Verifica quais runtimes podem executar um `.riv`. Detecta os recursos usados pelo arquivo e retorna `ok` / `warn` / `unsupported` / `unknown` para cada alvo (web, iOS, Android, Flutter, Unity, React Native). A tabela de compatibilidade cobre apenas combinações com fonte documentada; as demais ficam como `unknown`. Também tenta carregar o arquivo no runtime WASM oficial incluído |
| `riv_extract_assets` | Extrai imagens e fontes embutidas de um `.riv` |
| `riv_visual_diff` | Diff de pixels entre dois arquivos `.riv`, com uma imagem de diferenças destacada. Com `scope`, falha se algo mudou fora da parte indicada |
| `riv_ab_compare` | Renderiza dois arquivos `.riv` nas mesmas condições e junta os dois em um único GIF/APNG rotulado, lado a lado (ou empilhados), para revisão humana. Enquanto o riv_visual_diff mede uma diferença em nível de pixel, esta ferramenta serve para comparar a olho duas coisas diferentes reproduzidas lado a lado |
| `riv_dump` | Dump de estrutura binária de baixo nível (typeKeys / propriedades / hierarquia) |
| `riv_slice_image` | Recorta partes de personagem de um PNG por polígono (para o rig com recortes) |
| `riv_rig_character` | **PNG de personagem → `.riv` com rig completo em uma chamada** |
| `riv_diff` | Diff estrutural entre dois arquivos `.riv` |
| `riv_studio` | **Studio web local**: interface escura no estilo do editor da Rive, com árvore de hierarquia, seleção, arrastar e redimensionar no canvas, inspetor, edição de keyframes na timeline, **editor de curvas bézier** (arrastar pontos de controle, hold/linear/cubic, 10 presets de easing), **visualização em grafo da máquina de estados** (grafo de nós, detalhes das transições, estados destacados pelo lint, destaque da reprodução em tempo real), **onion skin**, desfazer/refazer, velocidade de reprodução, exportação com um clique (PNG/APNG/GIF/WebM), pré-visualização ao vivo com hot reload, em inglês e japonês. `share: true` também abre uma **visualização somente leitura na LAN** atrás de uma URL com token impossível de adivinhar (apenas reprodução, navegação pela timeline e inputs da máquina de estados; o Studio editável continua em 127.0.0.1) |
| `riv_studio_notes` | Lê o chat do Agent do Studio (com o contexto anexado automaticamente: seleção, artboard, animação, tempo de reprodução) e publica respostas de volta nele |
| `riv_ui_detect` | **Lê uma captura de tela de UI**, ou, com `svgPath`, um SVG do Figma/Illustrator: encontra painéis, trechos de texto e imagens, e devolve uma árvore aninhada de elementos com retângulos, raios de canto e cores de preenchimento, além de um PNG numerado com sobreposição. Cada elemento informa como seria reconstruído (`vector-panel` / `vector-shape` / `vector-text` / `raster`) e como se apresenta (`panel` / `text` / `image` / `line`), em campos separados. Trata só de geometria: não distingue um botão de um card |
| `riv_ui_prototype` | **Captura de tela → `.riv` animado em mais uma chamada**: atribua um papel a cada elemento detectado e obtenha um protótipo funcional: retângulos vetoriais onde é possível reconstruí-los, recortes de imagem onde não é, uma entrada por papel, hover e press em cards e botões. O texto é recortado com uma máscara alfa real quando o modelo de cor permite. Quando não permite, o elemento aparece no lugar, com fade, em vez de se mover, e os avisos informam isso |
| `riv_setup` | **Configuração do ambiente em uma chamada**: instala a skill rive-design-guidelines incluída em `.claude/skills/` (projeto) ou `~/.claude/skills/` (usuário), para que o fluxo profissional seja acionado automaticamente; a confirmação acontece pelo prompt normal de permissão de ferramentas |

### Captura de tela → protótipo animado

![Captura de tela até o protótipo](docs/media/ui-prototype-demo.gif)

`riv_ui_detect` lê uma captura de tela de UI e a transforma em uma árvore de elementos com uma sobreposição numerada. Atribua um papel a cada elemento e o `riv_ui_prototype` gera um `.riv` funcional. Painéis voltam como retângulos vetoriais editáveis, imagens como recortes, e o texto é recortado com uma máscara alfa real quando o modelo de cor permite. Quando não permite, o elemento aparece no lugar, com fade, em vez de se mover, e a ferramenta informa isso. Os limites do detector foram medidos, não apenas afirmados: veja [docs/ui-screenshot-to-prototype.md](docs/ui-screenshot-to-prototype.md).

**Se você ainda tiver a fonte vetorial, passe `svgPath` no lugar de `imagePath`** nas mesmas duas ferramentas: use o Copy as SVG do botão direito no Figma, ou qualquer exportação do Illustrator. Nesse caso, nada é estimado: retângulos, preenchimentos, raios de canto e a árvore pai/filho são lidos do arquivo; a arte mantém os vértices bézier originais; `<text>` vira texto editável do Rive (passe `fonts` com as fontes do próprio design; um trecho cujos glifos estiverem faltando é gravado como imagem, e não como tofu, sempre com um aviso); dados de `<image>` embutidos viram um asset de imagem; e os nomes das camadas do Figma chegam como dicas de papel. Nada é buscado na rede, a não ser que você ative a opção definindo `FIGMA_TOKEN`, que habilita um argumento `figmaUrl` capaz de puxar um frame direto da API REST do Figma. Sem essa variável, o argumento gera erro, nenhuma requisição é feita, e nenhuma outra ferramenta a lê. O editor da Rive aceita SVGs colados desde 2023. O que essas duas chamadas acrescentam é que nem editor nem pessoa entram no processo, e que os papéis trazem o movimento junto, com entradas, loops ambientes e estados de hover e press.

### Exemplos: assets profissionais na entrada, movimento profissional na saída

Quatro cenas de exemplo são construídas de ponta a ponta pelo pipeline, e cada uma pode ser reconstruída com `node samples/<name>/build-scene.mjs`:

- [`samples/weather-widget/`](samples/weather-widget/) — a animação de destaque acima: um card de clima de UI que alterna entre sol, chuva (com um clarão de raio) e sol de novo, em uma única timeline em loop. Sol, nuvem e raio do Twemoji importados como SVG, cores vindas de `riv_design_tokens`, movimento ambiente vindo dos presets, tudo recortado dentro do card.
- [`samples/cosmic-journey/`](samples/cosmic-journey/) — **toda a arte é de design profissional** (foguete, planeta com anéis, lua, estrelas e cometa do Twemoji, obtidos como SVG pelo npm e convertidos com `riv_import_svg`); cores vindas de `riv_design_tokens`, movimento dos presets e composição corrigida no ciclo do `riv_critique`.
- [`samples/night-delivery/`](samples/night-delivery/) — **remix de um `.riv` profissional**: o caminhão oficial da Rive (arte bézier desenhada à mão *e* suas trilhas de animação de roda e carroceria, ajustadas à mão) é extraído com `riv_decompile` e composto em uma nova cena noturna, com uma lua do Twemoji, uma estrada em rolagem e um feixe de farol com modo de mesclagem `screen`.
- [`samples/launch-success/`](samples/launch-success/) — SVG feito à mão + tokens + presets + draw-on com TrimPath + partículas + máquina de estados intro→idle.

<p align="center"><img src="samples/cosmic-journey/cosmic.gif" width="420" alt="Cosmic Journey: toda a arte importada de SVGs de design profissional"><br><img src="samples/night-delivery/delivery.gif" width="420" alt="Night Delivery: .riv profissional descompilado e remixado"></p>

Arte do Twemoji © Twitter/X e colaboradores, [CC-BY 4.0](https://creativecommons.org/licenses/by/4.0/); a arte do caminhão vem dos arquivos de exemplo oficiais da Rive.

### Orientação sobre qualidade de design

A saída do `riv_create` pode parecer formas chapadas de "placeholder de IA" se o cliente simplesmente improvisar a spec da cena. O servidor incorpora a qualidade à estrutura. O fluxo recomendado para qualquer cena não trivial é:

1. `riv_design_tokens` → use apenas a paleta, os gradientes, as durações e os easings devolvidos (nunca invente valores hex nem tempos improvisados)
2. `riv_create` com `presets` de movimento, em vez de keyframes escritos à mão, sempre que houver um preset adequado
3. `riv_critique` → observe os frames, pontue a checklist de 7 eixos, corrija o que ficar abaixo de 4 e rode de novo (pelo menos duas vezes)

O mesmo fluxo, somado às regras de ofício para criação manual (curvas bézier, semântica de easing, rigging), está disponível como o prompt MCP `rive-design-guidelines`. Ele também traz receitas numéricas (tokens de espaçamento e de tempo, regras de composição e de camadas, anti-padrões a evitar) em 6 seções dedicadas. Para clientes sem suporte a prompts MCP, ele vem como um arquivo de skill portátil em [`skills/rive-design-guidelines/SKILL.md`](skills/rive-design-guidelines/SKILL.md).

## Início rápido

**Plugin do Claude Code (recomendado)**: com uma única instalação você recebe o servidor MCP, a skill de diretrizes de design e o agente `rive-designer`:

```
/plugin marketplace add ODU33104/rive-mcp
/plugin install rive-mcp@rive-tools
```

Ou instale pelo npm:

```bash
# Registrar no Claude Code (escopo user = disponível em todos os projetos)
claude mcp add --scope user rive -- npx -y rive-mcp-server
```

Ou instale globalmente primeiro:

```bash
npm install -g rive-mcp-server
claude mcp add --scope user rive -- rive-mcp
```

Ou execute a partir do código-fonte:

```bash
git clone https://github.com/ODU33104/rive-mcp.git
cd rive-mcp
npm install
npm run build
claude mcp add --scope user rive -- node /absolute/path/to/rive-mcp/dist/index.js
```

Para verificar o registro, rode `claude mcp list`: `rive` deve aparecer como Connected. Reinicie o Claude Code depois de registrar e peça para ele rodar `riv_list` em uma pasta, para confirmar que as ferramentas respondem.

Um navegador baseado em Chromium é detectado automaticamente, nesta ordem (não é preciso instalar nada se o Chrome ou o Edge já estiverem presentes):

1. Variável de ambiente `RIVE_MCP_CHROME` (caminho do executável do Chrome/Edge)
2. Cache de navegadores do Playwright
3. Chrome instalado → Edge

Requer Node.js 20 ou superior e um navegador baseado em Chromium (Chrome, Edge ou Chromium). Se nenhum for detectado, defina a variável de ambiente `RIVE_MCP_CHROME` com o caminho do executável.

Os caminhos relativos nos argumentos das ferramentas são resolvidos a partir do diretório de trabalho em que o servidor MCP foi iniciado. Na dúvida, use caminhos absolutos.

## Prévia no chat e perfis de ferramentas

`riv_preview` abre um player dentro do chat quando o cliente oferece suporte a [MCP Apps](https://modelcontextprotocol.io/extensions/apps/overview): reproduzir, percorrer o tempo, mudar entradas e valores de ViewModel e tocar na arte. `riv_create`, `riv_quick_create` e `riv_critique` mostram os resultados no mesmo player. Os demais clientes recebem texto e uma imagem estática, como antes. O player não carrega nada da rede.

As definições de ferramentas ocupam contexto do modelo em cada requisição. `RIVE_MCP_PROFILE` expõe só o necessário:

| Perfil | Ferramentas | Para |
|---|---|---|
| `full` (padrão) | 42 | Tudo |
| `creator` | 30 | Criar, importar assets, exportar, o Studio |
| `ci` | 13 | Verificações e comparações; nada que reescreva um `.riv` |
| `core` | 8 | Criar, editar, renderizar, prévia, crítica, lint. Menos de 4.000 tokens de definições |

Por exemplo: `claude mcp add --scope user -e RIVE_MCP_PROFILE=core rive -- npx -y rive-mcp-server`. `RIVE_MCP_UI=off` desliga o player no chat e `on` o força.

O mesmo player existe como extensão do VS Code, que abre arquivos `.riv` e lista o que está quebrado neles. Compile a partir de [vscode/](vscode/README.md).

## O Studio: colaboração entre humano e IA

`riv_studio` abre uma página web local onde uma pessoa pode inspecionar, editar diretamente e pedir alterações no que a IA criou (inclui guia de primeiro uso; interface em inglês e japonês):

1. **Deixe a IA construir**: "crie um .riv de uma bola quicando e abra com o riv_studio"
2. **Interaja com o arquivo**: clique e arraste objetos no canvas e ajuste números e cores no inspetor (as mudanças são aplicadas na hora)
3. **Peça para a IA**: escreva mudanças maiores no painel **Agent** e depois diga "verifique as notas do Studio" no chat
4. Quando a IA edita o arquivo, o navegador recarrega na hora (hot reload), e a IA registra no mesmo chat o que mudou

Também funciona sem um JSON de cena: qualquer `.riv` pode ser editado propriedade por propriedade, pela hierarquia e pelo inspetor.

![Pré-visualização da animação renderizada pelo Studio](docs/media/studio-anim-preview-v05.gif)

### Visão geral dos recursos

**Organizado como o editor que você já conhece**: o Studio segue o modelo de operação do editor oficial da Rive. Há um seletor de modo **Design / Animate**, um painel de Hierarchy com `Expand All` / `Collapse All` / `Deep Expand` / `Deep Collapse` no botão direito e um filtro por nome, as seções `Data / Assets / Animations / Agent` em acordeão na parte de baixo do painel esquerdo, e uma barra de status `Console / Problems / Changes` no rodapé. Problems usa as mesmas verificações estáticas do `riv_lint`, e clicar em um achado leva até ele no grafo da máquina de estados.

**Os keys são criados onde você espera**: no modo Animate, cada linha animável do inspetor ganha um botão de key em losango, com três estados: vazio (sem trilha), azul contornado (animado, mas sem key sob o playhead) e azul preenchido (com key neste ponto). Clique para criar ou remover uma key no playhead. O dope sheet, abaixo, serve para ler e reorganizar o que já existe.

**Vários artboards e snapshots**: alterne entre os artboards de um arquivo com uma barra de abas, e salve, restaure ou exclua snapshots nomeados das suas edições, com um histórico separado do desfazer/refazer.

![Abas de artboards e snapshots](docs/media/studio-artboards-v05-en.jpg)

**Timeline / dope sheet**: keyframes por trilha, com controle de busca, zoom e velocidade de reprodução. Selecione com marquee ou Shift+clique entre trilhas, arraste uma seleção inteira de keyframes de uma vez, e copie e cole com Ctrl+C/V, ancorado no playhead (as curvas são mantidas).

![Timeline](docs/media/studio-timeline-v05-en.jpg)

![Seleção múltipla no dope sheet](docs/media/studio-dopesheet-v05-en.jpg)

**Editor de curvas bézier**: escolha um trecho entre keyframes, arraste os pontos de controle ou aplique um dos 10 presets de easing. Troque qualquer trecho entre hold / linear / cubic.

![Editor de curvas](docs/media/studio-curve-v05-en.jpg)

**Visualização em grafo da máquina de estados**: camadas, estados e transições como um grafo de nós. Clique em uma transição para ver sua duração, exitTime e condições. Integrado ao lint: estados inalcançáveis ficam em vermelho, autotransições incondicionais em amarelo, e o estado ativo fica destacado durante a reprodução.

![Grafo da máquina de estados](docs/media/studio-smgraph-v05-en.jpg)

**Área de testes da máquina de estados**: alterne inputs booleanos e dispare triggers pelo navegador para ver as transições acontecendo.

![Inputs da máquina de estados](docs/media/studio-sm-inputs-v05-en.jpg)

**Onion skinning**: mostra em fantasma de 0 a 5 frames ao redor, com opacidade proporcional à distância, para conferir as trajetórias do movimento de relance.

![Onion skin](docs/media/studio-onion-v05-en.jpg)

**Edição direta**: selecione na hierarquia ou no canvas e edite posição, rotação, escala, cores e texto no inspetor, com desfazer/refazer.

![Edição no inspetor](docs/media/studio-edit-v05-en.jpg)

**Sobreposição de ossos e posing**: veja o esqueleto de ossos sobre o canvas, acompanhando o playhead (ao navegar na timeline, reproduzir ou pausar, sempre aparece a pose avaliada pelo runtime). Com a animação pausada, arraste para girar um osso (FK) e grave a pose atual como keyframe.

![Sobreposição de ossos](docs/media/studio-bones-v05-en.jpg)

**Agent chat**: uma conversa de duas vias, e não uma caixa de sugestões. Sua mensagem vai junto com a seleção, o artboard, a animação e o tempo do playhead atuais; a IA a recebe pelo `riv_studio_notes` e publica o resultado na mesma conversa, para você ver o que mudou sem sair do Studio.

![Agent chat](docs/media/studio-agent-chat-v05-en.jpg)

## Exportação com um clique

Clique em PNG / APNG / GIF / WebM na barra de ferramentas do Studio para renderizar a animação atual na hora. Para uma exportação rápida de pré-visualização, não é preciso ir e voltar pelo MCP.

![Painel de exportação](docs/media/studio-export-v05-en.jpg)

## Animação de personagens

Transforme um único PNG de personagem em um `.riv` com movimento natural:

- `riv_slice_image` recorta orelhas, cauda etc. por polígono, e o `riv_rig_character` monta o rig inteiro em uma chamada: grupos de pivô, um mesh contínuo de cabeça com 2 ossos para a inclinação, piscar de olhos em vetor, animações idle e happy e um trigger `happy`
- Ou monte manualmente com `riv_create`: incorporação de imagens, meshes em grade com keyframes por vértice, cadeias de ossos com skinning ponderado por distância, constraints de IK

## Exemplos de prompts

Exemplos para um repositório clonado. Com a versão do npm, o exemplo fica no pacote, em `<npm root -g>/rive-mcp-server/samples/` (instalação global), ou use o caminho do seu próprio arquivo `.riv`.

- "Liste os arquivos riv em `samples/` e inspecione vehicles.riv"
- "Renderize a animação `curves` como GIF"
- "Crie um riv de neve caindo sobre um céu noturno e abra no studio"
- "Faça o rig de `characters/cat.png`: as orelhas e a cauda devem se mover, e ele deve parecer feliz ao clicar"
- "Verifique as notas do studio" *(depois de digitar o feedback na interface do Studio)*
- "Escreva o código de integração em React para este arquivo"

## Desenvolvimento

```bash
npm run build      # vendor runtime assets + tsc
npm run test:e2e   # spawns the real server, calls the tools over JSON-RPC
```

`docs/riv-format.md` documenta o conhecimento obtido por engenharia reversa sobre o formato binário `.riv` usado pelo writer (typeKeys/propertyKeys resolvidos a partir das definições de tipo do `rive-runtime` oficial, incluídas em `vendor/rive-defs/defs.json`).

<a id="limitations"></a>
## Benchmark

[benchmark/](https://github.com/ODU33104/rive-mcp/tree/main/benchmark) passa arquivos e cenas quebrados pelo rive-mcp, pelo runtime web oficial e pela CLI oficial. Os casos, os critérios, os resultados brutos e também a primeira execução, que foi pior, estão todos lá, e um único comando repete tudo.

## Limitações

- A enumeração de text runs não é exposta pela API do runtime (o acesso pelo nome funciona)
- A saída em GIF não tem transparência (é composta sobre uma cor de fundo)
- O renderizador de pré-visualização Canvas2D pode mostrar emendas de mesh que não existem no arquivo (WebGL e Skia renderizam sem problemas)
- `fill.feather`/`stroke.feather` (desfoque vetorial) são gravados corretamente no `.riv`, mas não são renderizados pelo pipeline de pré-visualização Canvas2D deste servidor; só o Rive Renderer com GPU oferece suporte
- Scripting em Luau e o motor de Layout não são gerados (a especificação do runtime ainda está mudando)
- A detecção por captura de tela (`riv_ui_detect`) é sensível a pequenas mudanças de pixel: um re-encode PNG sem perdas dá o mesmo resultado, mas um ruído de ±2 nos canais RGB reclassifica a maioria dos painéis vetoriais e pode quase triplicar a contagem de elementos. Todo preenchimento sólido é renderizado como teste contra a captura antes de ser entregue, então o que sobrevive foi medido e confere com a original. O custo é que a fidelidade vence a editabilidade em páginas com muitas fotos, onde a maioria dos elementos volta como recortes que só aparecem com fade. Veja [docs/ui-screenshot-to-prototype.md](docs/ui-screenshot-to-prototype.md) para os números medidos e o restante dos limites

## Acesso a arquivos

Todo caminho que uma ferramenta usa, para ler ou gravar, precisa resolver para dentro de uma pasta permitida. Por padrão, é o diretório de trabalho do servidor (a pasta pessoal do usuário, quando o servidor é iniciado com `/` como diretório de trabalho). Caminhos que saem dele por `..`, caminho absoluto ou link simbólico são recusados. Para permitir outras pastas, defina `RIVE_MCP_ROOTS` com uma lista separada por `:` (`;` no Windows), por exemplo `claude mcp add --scope user -e RIVE_MCP_ROOTS=/Users/me/designs rive -- npx -y rive-mcp-server`. Definir a variável substitui o padrão, então o diretório de trabalho precisa ser incluído se ainda for necessário.

<a id="network-access"></a>
## Acesso à rede

O servidor roda localmente. Ele só faz requisições externas nestes casos:

- `riv_asset_search`: a API do Iconify (`api.iconify.design`)
- `figmaUrl` em `riv_ui_detect` / `riv_ui_prototype`: a API REST do Figma (`api.figma.com`), e somente quando `FIGMA_TOKEN` estiver definido no ambiente do servidor. Sem ele, nenhuma requisição é feita
- `riv_studio` com `share: true`: uma visualização somente leitura que outros dispositivos da mesma LAN podem abrir. Isso é tráfego de entrada, não uma chamada externa
- A primeira execução de `npx -y rive-mcp-server` baixa o pacote do npm

## Perguntas frequentes

### Qual é a diferença para o MCP oficial da Rive?

O servidor MCP da própria Rive faz parte do editor de desktop dela para Windows e macOS. O app precisa estar aberto, e a IA edita o arquivo que você tem aberto ali. O rive-mcp trabalha diretamente com arquivos `.riv`, sem o editor, e os renderiza para que a IA veja o resultado. Se você já cria no editor, use o oficial. A CLI oficial da Rive gera arquivos a partir do formato de texto próprio dela (RML) e funciona sem abrir o editor. O rive-mcp abre os arquivos `.riv` que você já tem, edita e devolve à IA as imagens renderizadas, então ele serve quando você quer alterar um arquivo pronto.

### Dá para converter SVG em Rive?

Dá. O `riv_import_svg` transforma os caminhos, gradientes e traços de um SVG em formas da Rive, e depois você pode pedir que elas se movam. Os grupos do SVG são achatados.

### Dá para converter Lottie em Rive, ou Rive em Lottie?

Nas duas direções. O `riv_lottie_import` traz as formas e os keyframes de um arquivo JSON do Lottie, mas não camadas de texto, máscaras nem mattes. O `riv_export_lottie` faz o caminho inverso e lista tudo o que não pôde ser convertido.

### Com quais apps de IA ele funciona?

Com qualquer cliente MCP que consiga iniciar um servidor no seu computador. Os comandos de instalação são para o Claude Code, e ele também já foi usado com o Codex. Em outros clientes, registre `npx -y rive-mcp-server` como comando.

### É grátis para trabalho comercial?

Sim. Os arquivos `.riv` e o código que ele gera são seus, para usar e vender. O próprio rive-mcp não é open source, então alterá-lo ou redistribuí-lo exige permissão por escrito. O seu app de IA pode ter custo próprio.

### Meus arquivos são enviados para algum lugar?

O rive-mcp lê e renderiza os arquivos no seu computador e não os envia. Ele só acessa a internet para algumas coisas, como buscar ícones ou ler uma URL do Figma que você informar. O que o seu app de IA envia para o modelo dele depende desse app.

### Onde posso reproduzir os arquivos?

Em apps e sites que usam os runtimes oficiais da Rive. O `riv_preflight` verifica um arquivo para web, iOS, Android, Flutter, Unity e React Native, e responde `unknown` quando a documentação da Rive não diz.

### Posso testar antes de instalar?

Pode. O site tem o Studio, o editor visual, rodando no navegador com uma animação pronta aberta. Conversar com a IA exige a versão instalada.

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
