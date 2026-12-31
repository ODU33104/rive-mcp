# rive-mcp

**在 Claude 中直接创建、编辑、检查、渲染并实时预览 Rive（`.riv`）动画，无需 Rive 编辑器，也无需订阅。服务器在你的电脑上运行；少数对外请求列在 [网络访问](#network-access) 中。**

|  | Rive 官方 MCP | Rive 官方 CLI | 图片转吉祥物生成器 | **rive-mcp** |
|---|---|---|---|---|
| 需要打开编辑器 | 是（桌面版） | 否 | 否 | **否** |
| 从零创建 `.riv` | 在编辑器中 | 由 RML 文本生成 | 由一张图片生成 | **由 JSON 场景描述生成** |
| 编辑已有的 `.riv` 文件 | 当前打开的文件 | 否 | 否 | **是，无损** |
| 渲染预览供 AI 检查 | — | 截图 | — | **单帧、GIF/APNG/视频、评审包** |
| 检查 / 修复 / 运行时预检 | — | 测试 | — | **是** |
| 带人机对话的本地 Studio | 编辑器本身 | — | — | **是** |
| 许可证 | Rive 套餐 | Rive 套餐 | 付费套餐 | **FSL-1.1-MIT（Fair Source，每个版本 2 年后转为 MIT）** |

路线图：[docs/ROADMAP.md](./docs/ROADMAP.md)。可以在 CI 中用 [GitHub Action](./docs/github-action.md) 验证 `.riv` 文件，也可以使用本地 Studio 的 Verify 标签页。

🌐 [English](./README.md) | [日本語](./README.ja.md) | **简体中文** | [한국어](./README.ko.md) | [Español](./README.es.md) | [Français](./README.fr.md) | [Deutsch](./README.de.md) | [Português (Brasil)](./README.pt-BR.md)

**官网: [rive-mcp.pages.dev](https://rive-mcp.pages.dev)**

[![rive-mcp on Glama](https://glama.ai/mcp/servers/ODU33104/rive-mcp/badges/score.svg)](https://glama.ai/mcp/servers/ODU33104/rive-mcp)

页面上会动的内容都是用 rive-mcp 制作的 `.riv` 文件。无需安装，就能在页面里用 Studio 打开这头鲸并动手修改。

<p align="center"><a href="https://rive-mcp.pages.dev"><img src="docs/media/site-hero.gif" width="720" alt="rive-mcp 官网：用 rive-mcp 制作的鲸在珊瑚礁中游动"></a></p>

## 开始创作 v0.15

从61个可编辑矢量模板中选择，自定义颜色、主题、速度和尺寸，测试状态机输入并下载经运行时验证的 .riv。独立本地Studio无需MCP客户端。以下命令使用已发布的npm包。

```bash
npx -y rive-mcp-server setup   # 检查环境，仅在找不到浏览器时安装 Chromium
npx -y rive-mcp-server studio
```

打开专用Studio URL，选择模板并按照三步指南操作。无需外部AI API，不会覆盖正在编辑的文件。

<p align="center"><img src="docs/media/gallery-demo.gif" width="640" alt="Template gallery: change color and theme, then download a validated .riv"></p>

[真实预览与演示](https://github.com/ODU33104/rive-mcp/actions/workflows/first-experience.yml) · [质量检查与限制](docs/v0.13-first-experience.md)

rive-mcp 是一个免费的 MCP（Model Context Protocol，模型上下文协议）服务器，让 Claude（或任何 MCP 客户端）完全控制 `.riv` 文件。与需要运行编辑器的官方 Rive MCP，或收费的第三方服务器不同，它只靠一个 `.riv` 文件就能工作，甚至可以通过直接序列化二进制格式，**从零生成 `.riv` 文件**。

渲染运行在无头 Chromium 中，使用的是 **Rive 官方运行时**（`@rive-app/canvas-advanced` WASM），因此预览结果与运行时的输出一致，但 [局限](#limitations) 中列出的 Canvas2D 差异除外。

![Studio 截图](docs/media/studio-overview-v05-en.jpg)

<p align="center"><img src="docs/media/showcase-weather.gif" width="380" alt="天气卡片组件，由设计令牌 → 专业素材 → 预设 → 评审管线生成（素材：Twemoji）"></p>
<p align="center"><i>这段动画完全由 <code>riv_create</code> 生成，没有使用 Rive 编辑器。</i></p>

## 主要特性

- **从 JSON 生成 `.riv`**：形状、渐变、内嵌 PNG、文字（包括沿路径排列的文字）、骨骼与蒙皮、IK（逆向运动学）、网格变形、带缓动的关键帧动画、多层状态机、监听器、事件、物理烘焙、粒子，以及可由时间轴或状态机触发的内嵌音频（WAV/MP3/FLAC）
- **几行代码生成场景**：场景规格中的 `generators` 可以根据种子值绘制鱼群、环绕的群组、摇摆的树枝、触手和上升的气泡，并生成无接缝的循环动画。`"smooth": true` 会沿你列出的点绘制平滑曲线，`points` 轨道可把一个轮廓变形为另一个，`dots` 可在一个形状中放入数百个小点
- **从结构上保证专业品质**：28 种语义化动效预设（`pop-in`、错峰的 `rise-in`、`breathing`、`stagger-in`、`parallax-drift`、`shimmer` 等），振幅与缓动经过专业调校；OKLCH 设计令牌生成器（`riv_design_tokens`）；动效质量 lint 规则（机械感的匀速运动、瞬移、缺少错峰）；以及一次调用即可完成的评审循环（`riv_critique`：帧图、客观指标与评分清单）
- **真正的矢量美术管线**：可导入 SVG（来自 Figma、Illustrator、Iconify，或离线时来自 `@twemoji/svg` 等 npm SVG 素材包），并转换为真正的贝塞尔路径（`riv_import_svg`、`riv_asset_search`）；可将现有 `.riv` 文件反编译为可编辑的规格（**包括渐变、混合模式和手工调校的动画轨道**，`riv_decompile`）；场景规格中还支持修剪路径（描边绘制）、裁剪蒙版、混合模式（`multiply` 阴影、`screen` 光晕）、沿路径运动、solo，以及解耦的贝塞尔控制柄
- **绘制与合成效果**：描边可设为内侧或外侧，支持虚线、角度渐变、以图片作为填充或描边、加法混合、柔边图层蒙版，以及为复杂美术作品启用的位图缓存，全部通过场景规格设置。本地预览不绘制图层蒙版和部分加法混合强度，使用这些功能时 `riv_create` 会发出警告
- **无损编辑现有 `.riv`**：可修改任意属性、替换文字、删除子树（引用会自动重新映射）
- **本地 Web Studio**：采用类似 Rive 编辑器的三栏界面（层级、支持点选与拖动的画布、检查器、时间轴），支持热重载，修改即时生效。另外还包括：用于手动调校关键帧缓动的**贝塞尔曲线编辑器**（拖动控制点，在 hold（阶跃）、线性、三次之间切换，附 10 个一键预设）；**状态机图视图**（以节点图显示图层、状态与转换，带 lint 结果，并在播放时高亮当前状态）；以及**洋葱皮**叠加（前后 0–5 帧），便于一眼看清运动过程
- **Studio 功能还在持续增加**：拖放替换内嵌素材图片（无损替换）、多画板标签页、命名快照的保存、恢复与删除、摄影表（Dope Sheet）中的框选与 Shift 点击多选（支持成组拖动及 Ctrl+C/V 复制粘贴），以及骨骼叠加层，可通过 FK（正向运动学）拖动摆姿势，并直接烘焙为关键帧
- **人 ⇄ AI 闭环**：Studio 中的双向 **Agent 聊天**。你输入反馈（会自动附上当前选中对象、画板、动画和时间点），AI 通过 `riv_studio_notes` 读取反馈、修改文件，并在同一个会话中回复；浏览器会立即更新
- **角色自动绑定**：一次调用，即可将角色 PNG 转换为已绑定的 `.riv`，包含抠图部件、骨骼蒙皮的头部网格、眨眼、待机与开心动画，以及状态机
- **数据绑定与管线工具**：`riv_inspect` 可解析 ViewModel 定义、实例（含解析后的值）、枚举、转换器以及绑定连线，目前支持数据绑定检查的工具还不多，它是其中之一；`riv_batch_render` 支持通配符，可在一次调用中为 CI 批量导出多个文件、多种格式；`riv_ab_compare` 可将两个文件并排合成一个带标签的 GIF/APNG，便于设计评审
- **发布前检查与修复** — `riv_preflight` 按运行时（web、iOS、Android、Flutter、Unity、React Native）报告有文档依据的对照表能确认的内容，其余为 `unknown`；`riv_repair` 逐项修复 lint 问题，会改变渲染结果的修改一律跳过；`riv_export_lottie` 列出丢失或近似的功能
- **端到端测试**：`test/e2e.mjs` 会启动服务器，并通过 JSON-RPC 在 `samples/vehicles.riv` 上调用其工具；生成的文件在这些测试中由官方运行时加载、渲染，并由状态机驱动

## 模板详情

50 个非角色模板的动画由弹簧模型计算，并烘焙为关键帧，各段之间的速度保持连续。在真实运行时以 240 Hz 测量，这些模板均不存在速度拐点，循环接缝处的数值偏差在 0.5% 以内；由数值驱动的模板（进度环和进度条、电池指示器、速度表）在 0 到 100 的每个整数处都精确跟随输入。测量仅涵盖位置、旋转和缩放，角色类模板尚未纳入。

如需将自己的场景保存为模板，请把它与 `register: {"id": "my-hero-card", "label": "Hero card"}` 一起通过 `scene` 传给 `riv_quick_create`。id 必须以 `my-` 开头，只能包含小写字母、数字和连字符，长度不超过 40 个字符。不能使用内置 id；已存在的 id 除非设置 `overwrite: true`，否则会被拒绝。每个模板以一个 JSON 文件的形式保存在 `RIVE_MCP_TEMPLATES_DIR` 指定的文件夹中（默认为 `~/.rive-mcp/templates`），之后可用 `template: "my-hero-card"` 调用。自定义模板不能包含文字或图片，注册后的模板会出现在 Studio 图库的 "custom" 类别下。

如需把多个内置模板合并为一个 .riv 文件，请向 `riv_quick_create` 传入 `compose` 并指定 2 到 4 个模板。每一项可以单独设置自定义内容和可选的 `name`，每个模板都会成为同一个 .riv 中的独立画板。`compose` 不能与顶层自定义内容同时使用。在 Studio 图库中，收藏和预设可以导出为 `rive-mcp-gallery-settings.json` 并再次导入；无效的值和重复的键会被拒绝，已有的有效预设会保留，冲突会被报告。在 Animate 模式下选中关键帧后，左右方向键每次移动 1 帧，Shift 加左右方向键每次移动 10 帧。

## 工具（42 个）

| 工具 | 功能 |
|---|---|
| `riv_quick_create` | 生成并验证自定义模板，预览或保存 .riv。`batch` 与 `outDir` 可在一次调用中生成多个模板，并返回一张总览图 |
| `riv_doctor` | 诊断Node、浏览器、WASM、端口及渲染。 |
| `riv_list` | 递归查找 `.riv` 文件（大小、格式版本） |
| `riv_inspect` | 完整元数据：画板、动画（时长 / fps / 循环）、状态机与输入；若文件使用了数据绑定，还会输出数据绑定结构（ViewModel 定义、含解析值的实例、枚举、转换器、绑定连线） |
| `riv_verify` | 验证状态机：在限定范围内用固定种子探索输入组合，保存到达的状态、代表帧和 HTML/JSON 报告。CLI：`rive-mcp verify <file.riv>`（CI 用退出码 0/1） |
| `riv_contract` | 根据 ViewModel 和输入定义生成带类型的契约代码，并找出版本之间的不兼容变更。CLI：`rive-mcp contract <file.riv> [--check baseline.json]`。见 [docs/contract.md](./docs/contract.md) |
| `riv_lint` | 静态诊断：失效引用、过大的内嵌素材、无法到达的状态机状态、无条件自转换（有死循环风险）、未使用的输入、轨道最后一个关键帧上被静默丢弃的缓动，以及**动效质量规则**（全程线性的“机械感”运动、瞬移物体、缺少错峰、单边缩放） |
| `riv_perf` | 在无头浏览器中播放文件，报告 fps、每帧 JavaScript 耗时、曲线与绘制调用次数，以及每帧都会重建的形状。数值是你的机器上的估算值 |
| `riv_preview` | 在聊天中播放 `.riv`，可拖动时间轴、修改输入和 ViewModel 的值（支持 MCP Apps 的客户端）。其他客户端收到文字摘要和静态图片 |
| `riv_render_frame` | 将任意时刻渲染为 PNG（内联图片 + 文件） |
| `riv_render_gif` | 将动画转换为预览用 GIF |
| `riv_render_apng` | 导出动画 PNG：24 位色彩 + Alpha 透明（可在 GitHub 上播放） |
| `riv_render_video` | 将动画或状态机录制为 WebM 视频 |
| `riv_render_sprites` | 雪碧图 PNG + JSON 元数据（供游戏引擎使用） |
| `riv_batch_render` | 一次调用，将一组任务（单个文件或通配符）渲染为 png/gif/apng/webm/sprites；每个任务的错误相互隔离，并附带耗时报告，专为 CI 设计 |
| `riv_play_state_machine` | 设置 / 触发输入 → 推进 → 状态转换报告（可选附帧截图） |
| `riv_generate_code` | 生成集成代码，使用真实的画板、SM、输入名称（React / JS / Vue / Svelte / Flutter）。`worker: true`（仅 JS）在 Web Worker 中绘制，因此大型画面不会阻塞页面 |
| `riv_create` | **根据 JSON 场景规格生成 `.riv`**：由官方运行时校验，并返回预览。支持带贝塞尔控制柄的顶点、弹性缓动、渐变、物理烘焙、粒子，以及**语义化动效预设**（`{"preset":"pop-in","target":"card"}` 会在服务端展开为经过专业调校的关键帧，包括入场、出场、强调与环境循环动画，群组可使用 `stagger` 错峰）。`generators`、`smooth` 曲线、`points` 变形和 `dots` 可在不手动计算坐标的情况下生成场景装饰，`scenePath` 可从 JSON 文件读取大型规格。还可以内嵌音频（WAV/MP3/FLAC），由时间轴帧或状态机进入时触发。AudioAsset 和 AudioEvent 会被正确写入，但只能在基于 GPU 的 Rive 运行时中播放，本服务器自带的预览不会播放 |
| `riv_design_tokens` | **在设计前生成设计令牌**：经 OKLCH 协调的调色板（附 WCAG 对比度）、渐变配对、Material Motion 的时长与缓动角色、间距/圆角/字号等级，由种子色与情绪基调决定，结果确定、可复现 |
| `riv_import_svg` | **SVG 转为 Rive 贝塞尔形状**（Figma / Illustrator 导出的文件、图标、插画）：完整的三次顶点、多轮廓路径、渐变、描边、嵌套变换。这样 AI 可以组合出专业的美术作品，而不是只用基本图形拼凑。生成的片段可通过 `imports` 接入 riv_create |
| `riv_asset_search` | 搜索 **Iconify 约 20 万个专业设计的图标**，并直接导入为 Rive 形状（需要联网） |
| `riv_lottie_import` | **Lottie/bodymovin JSON 转为 Rive 场景片段**：引入 LottieFiles 庞大的免费专业动画素材库，*既有美术，也有动作编排*：带精确贝塞尔缓动曲线的关键帧变换（不是用预设近似）、路径变形（逐顶点关键帧）、形状/空图层/预合成图层、渐变、修剪路径描边绘制、可见性时间段。不支持的部分（文字图层、遮罩、轨道遮罩 matte 等）会被计数并报告，而不会静默丢弃 |
| `riv_from_gif` | **GIF 动画转为可编辑、可交互的 .riv**：把 GIF 描成带关键帧的矢量部件，选出待机循环，并加上点击反应、`lookX`/`lookY`、拆开部件的开关和可换色的 ViewModel。在官方运行时中逐帧与 GIF 对比；无法还原的图会说明原因并拒绝，而不会返回损坏的结果。最适合平涂的卡通风格动画 |
| `riv_decompile` | **.riv 转为可编辑的场景规格**：用于研究或改编专业文件（贝塞尔路径、渐变、solo、修剪路径、带命名缓动的动画）；不支持的类型会被计数，不会静默丢弃 |
| `riv_critique` | **一次调用即可获得的评审包，让视觉语言模型（VLM）看到运动过程**：胶片条（帧由左到右）、洋葱皮叠加（运动拖尾）、运动报告（每个动画对象的净位移向量）、客观指标（贝塞尔比例、调色板标记、缓动分布）+ lint 结果 + 固定的 7 项评分清单，其中包括空间与方向一致性（每个运动对象是否朝向其美术素材的正面移动？透视是否一致？） |
| `riv_edit` | 无损编辑现有 `.riv` 文件：设置属性、替换命名文本、删除子树，**增加 / 替换 / 删除关键帧**。指定 `scope`（动画、时间范围或画面区域）后，只要范围外有一个像素变化，就不会写入 |
| `riv_optimize` | 在不改变视觉输出的前提下缩小 `.riv`：删除之前编辑留下的未被引用的插值器、事件和空轨道，对严格线性段上的冗余关键帧进行抽稀（Douglas-Peucker 算法，保证缓动安全：三次段与 hold 段绝不改动），并可通过 `dryRun` 输出计划报告（`limit` 设定列出的条目数） |
| `riv_repair` | 逐项修复可以安全修复的 lint 问题，每次只改一处。每个候选项都会与原文件逐像素比较，若会改变渲染结果则跳过并说明原因。涵盖未使用的输入、失效的缓动、断开的引用和未使用的插值器。`dryRun` 只输出计划，不写入任何内容。写入 `out`；未指定 `out` 时在源文件旁生成 `<名称>.repaired.riv` |
| `riv_export_lottie` | 将 `.riv` 中的一个动画导出为 Lottie JSON。无法转换的功能列在 `lost` 中，近似处理的功能列在 `approximated` 中。像素比对结果标记为未验证 |
| `riv_preflight` | 检查 `.riv` 能否在各目标运行时中运行。检测文件使用的功能，并为每个目标（web、iOS、Android、Flutter、Unity、React Native）返回 `ok` / `warn` / `unsupported` / `unknown`。兼容性表只覆盖有明确来源依据的组合，其余结果为 `unknown`。同时尝试用随附的官方 WASM 运行时加载该文件 |
| `riv_extract_assets` | 从 `.riv` 中提取内嵌的图片和字体 |
| `riv_visual_diff` | 对两个 `.riv` 文件做像素级比对，并生成高亮差异图。指定 `scope` 后，范围外有变化即判为不通过 |
| `riv_ab_compare` | 在相同条件下渲染两个 `.riv` 文件，合成为一个带标签的左右并排（或上下堆叠）GIF/APNG，供人工评审。riv_visual_diff 衡量的是像素级差异，而这个工具用于并排对比两段不同的动画，靠肉眼判断 |
| `riv_dump` | 底层二进制结构导出（typeKeys / properties / hierarchy） |
| `riv_slice_image` | 按多边形从 PNG 中切出角色部件（用于抠图绑定） |
| `riv_rig_character` | **角色 PNG 一次调用生成完整绑定的 `.riv`** |
| `riv_diff` | 比较两个 `.riv` 文件的结构差异 |
| `riv_studio` | **本地 Web Studio**：仿 Rive 编辑器的深色界面，包括层级树、画布的选择/拖动/缩放、检查器、关键帧时间轴编辑、**贝塞尔曲线编辑器**（拖动控制点，hold/线性/三次，10 种缓动预设）、**状态机图视图**（节点图、转换详情、lint 高亮的状态、播放时的实时高亮）、**洋葱皮**叠加、撤销/重做、播放速度、一键导出（PNG/APNG/GIF/WebM）、实时预览与热重载，支持英文和日文界面。设置 `share: true` 时还会开启一个**只读局域网视图**，访问地址为难以猜测的令牌 URL（仅支持播放、拖动时间轴和状态机输入；可编辑的 Studio 仍只在 127.0.0.1 上运行） |
| `riv_studio_notes` | 读取 Studio 的 Agent 聊天（自动附带的上下文：选中对象、画板、动画、播放时间），并将回复发回聊天中 |
| `riv_ui_detect` | **读取 UI 截图**，或在使用 `svgPath` 时读取 Figma / Illustrator 的 SVG：识别面板、文字段和图片，返回嵌套的元素树，包括矩形、圆角半径和填充颜色，并生成带编号的叠加 PNG。每个元素会分别标明重建方式（`vector-panel` / `vector-shape` / `vector-text` / `raster`）和外观类型（`panel` / `text` / `image` / `line`）。它只处理几何信息，无法分辨按钮与卡片 |
| `riv_ui_prototype` | **截图再多一次调用即可得到动画 `.riv`**：为每个识别出的元素指定角色，即可得到可用的原型：能重建的部分用矢量矩形，不能重建的用图片切片，每种角色有一个入场动画，卡片和按钮有悬停与按下效果。在颜色模型适用时，文字会用真正的 Alpha 蒙版抠出；不适用时，该元素会原地淡入而不是移动，并在警告中说明 |
| `riv_setup` | **一次调用完成环境配置**：将内置的 `rive-design-guidelines` 技能安装到 `.claude/skills/`（项目级）或 `~/.claude/skills/`（用户级），使专业工作流能够自动触发。确认通过常规的工具权限提示完成 |

### 截图 → 动画原型

![截图生成原型](docs/media/ui-prototype-demo.gif)

`riv_ui_detect` 会把 UI 截图读成一棵带编号叠加图的元素树；为每个元素指定角色后，`riv_ui_prototype` 会生成可用的 `.riv`。面板会以可编辑的矢量矩形返回，图片会以图片切片返回；在颜色模型适用的地方，文字会用真正的 Alpha 蒙版抠出，不适用的地方，该元素会原地淡入而不是移动，并会在结果中说明。检测器的局限是实测得出的，而不是凭空断言，详见 [docs/ui-screenshot-to-prototype.md](docs/ui-screenshot-to-prototype.md)。

**如果手上还有矢量源文件，请对同样的两个工具传入 `svgPath` 而不是 `imagePath`**。例如 Figma 中的右键 → Copy as SVG，或任意 Illustrator 导出的文件。此时不做任何估计：矩形、填充、圆角半径以及父子层级树都直接从文件中读取，美术素材保留真实的贝塞尔顶点；`<text>` 会变为可编辑的 Rive 文字（可传入 `fonts` 以使用设计稿中的字体；缺少字形的文字段会被烘焙为图片而不是缺字方框，并始终给出警告）；内嵌的 `<image>` 数据会变为图片素材；Figma 图层名称会作为角色提示传入。除非你设置了 `FIGMA_TOKEN` 主动开启，否则不会通过网络获取任何内容。设置后会启用 `figmaUrl` 参数，可直接从 Figma REST API 拉取一帧；没有该环境变量时，使用该参数会报错，并且不会发出任何请求，其他工具也不会读取它。Rive 编辑器自 2023 年起就支持粘贴 SVG；这两个调用新增的是：整个过程中无需编辑器，也无需人工参与，并且角色自带动效（入场、环境循环以及悬停/按下状态）。

### 展示样例：专业素材输入，专业动效输出

四个示例场景均由管线端到端生成，每个都可以通过 `node samples/<name>/build-scene.mjs` 重新构建：

- [`samples/weather-widget/`](samples/weather-widget/)：即上方的主视觉动画，一个 UI 天气卡片，在同一条循环时间轴上依次呈现晴天 → 雨天（带闪电）→ 晴天。Twemoji 的太阳、云朵和闪电以 SVG 导入，颜色来自 `riv_design_tokens`，环境动效来自预设，所有内容都裁剪在卡片之内。
- [`samples/cosmic-journey/`](samples/cosmic-journey/)：**所有美术素材都经过专业设计**（Twemoji 的火箭、带环的行星、月亮、星星、彗星，通过 npm 以 SVG 获取，并用 `riv_import_svg` 转换）；颜色来自 `riv_design_tokens`，动效来自预设，构图则通过 `riv_critique` 循环修正。
- [`samples/night-delivery/`](samples/night-delivery/)：**改编一个专业的 `.riv` 文件**：Rive 官方的卡车（手绘贝塞尔美术，*以及*经过手工调校的车轮与车身动画轨道）通过 `riv_decompile` 提取，并与 Twemoji 的月亮、滚动的道路，以及使用 `screen` 混合模式的车灯光束组合成一个新的夜景场景。
- [`samples/launch-success/`](samples/launch-success/)：手工编写的 SVG，加上设计令牌、预设、TrimPath 描边绘制、粒子，以及从入场到待机的状态机。

<p align="center"><img src="samples/cosmic-journey/cosmic.gif" width="420" alt="Cosmic Journey：所有美术素材均导入自专业设计的 SVG"><br><img src="samples/night-delivery/delivery.gif" width="420" alt="Night Delivery：经过反编译与改编的专业 .riv 文件"></p>

Twemoji 美术素材 © Twitter/X 及其贡献者，采用 [CC-BY 4.0](https://creativecommons.org/licenses/by/4.0/) 许可；卡车美术素材来自 Rive 官方示例文件。

### 设计质量指南

如果客户端只是随手编写场景规格，`riv_create` 的输出可能看起来像扁平的“AI 占位”图形。服务器在结构上内置了质量保障。对于任何非简单的场景，推荐流程如下：

1. `riv_design_tokens` → 只使用返回的调色板、渐变、时长和缓动（切勿自行编造十六进制颜色或临时拼凑的时长）
2. `riv_create` 在合适的地方使用动效 `presets`，而不是手写关键帧
3. `riv_critique` → 查看帧图，按 7 项清单打分，修正低于 4 分的项目，然后重新运行（至少两次）

同样的流程，外加手工编写的制作规则（贝塞尔曲线、缓动语义、绑定），以 `rive-design-guidelines` MCP prompt 的形式提供。它还在 6 个专门章节中提供了数值配方（间距与时间令牌、构图与分层规则、需要避免的反模式）。对于不支持 MCP prompts 的客户端，它以可移植的技能文件形式提供，位于 [`skills/rive-design-guidelines/SKILL.md`](skills/rive-design-guidelines/SKILL.md)。

## 快速开始

**Claude Code 插件（推荐）**：一次安装即可同时获得 MCP 服务器、设计指南技能和 `rive-designer` agent：

```
/plugin marketplace add ODU33104/rive-mcp
/plugin install rive-mcp@rive-tools
```

也可以从 npm 安装：

```bash
# Register with Claude Code (user scope = available in every project)
claude mcp add --scope user rive -- npx -y rive-mcp-server
```

或先全局安装：

```bash
npm install -g rive-mcp-server
claude mcp add --scope user rive -- rive-mcp
```

或从源码运行：

```bash
git clone https://github.com/ODU33104/rive-mcp.git
cd rive-mcp
npm install
npm run build
claude mcp add --scope user rive -- node /absolute/path/to/rive-mcp/dist/index.js
```

运行 `claude mcp list` 检查注册情况：`rive` 应显示为 Connected。注册后重启 Claude Code，然后让它对某个文件夹运行 `riv_list`，确认工具能够响应。

服务器会按以下顺序自动检测基于 Chromium 的浏览器（如果已安装 Chrome 或 Edge，则无需额外安装）：

1. `RIVE_MCP_CHROME` 环境变量（Chrome/Edge 可执行文件的路径）
2. Playwright 浏览器缓存
3. 已安装的 Chrome → Edge

需要 Node.js 20 及以上版本，以及基于 Chromium 的浏览器（Chrome、Edge 或 Chromium）。若未检测到，请将 `RIVE_MCP_CHROME` 环境变量设置为可执行文件的路径。

工具参数中的相对路径会相对于 MCP 服务器启动时的工作目录解析。不确定时请使用绝对路径。

## 聊天内预览与工具配置

如果客户端支持 [MCP Apps](https://modelcontextprotocol.io/extensions/apps/overview)，`riv_preview` 会在聊天中打开播放器：播放、拖动时间轴、修改输入和 ViewModel 的值、直接操作画面。`riv_create`、`riv_quick_create` 和 `riv_critique` 的结果也显示在同一个播放器中。不支持的客户端仍然收到文字和静态图片。播放器不会从网络加载任何内容。

工具定义在每次请求中都会占用模型上下文。用 `RIVE_MCP_PROFILE` 可以只公开需要的工具：

| 配置 | 工具数 | 用途 |
|---|---|---|
| `full`（默认） | 42 | 全部 |
| `creator` | 30 | 制作、导入素材、导出、Studio |
| `ci` | 13 | 检查与对比，不含会改写 `.riv` 的工具 |
| `core` | 8 | 创建、编辑、渲染、预览、点评、lint，定义少于 4,000 token |

例如：`claude mcp add --scope user -e RIVE_MCP_PROFILE=core rive -- npx -y rive-mcp-server`。`RIVE_MCP_UI=off` 关闭聊天内播放器，`on` 强制开启。

同样的播放器也可以作为 VS Code 扩展使用：打开 `.riv` 文件即可播放，并列出其中损坏的地方。从 [vscode/](vscode/README.md) 构建。

## Studio：人 ⇄ AI 协作

`riv_studio` 会打开一个本地网页，人可以在其中检查、直接编辑 AI 生成的任何内容，并提出修改要求（包含首次使用引导，界面为英文/日文）：

1. **让 AI 来构建**：“创建一个弹跳小球的 riv 并用 riv_studio 打开”
2. **直接动手改**：在画布上点击或拖动对象，在检查器中调整数值和颜色（即时生效）
3. **请 AI 修改**：在 **Agent** 面板中输入较大的修改需求，然后在聊天中说“查看 Studio notes”
4. AI 修改文件后，浏览器会立即热重载，并在同一个聊天中回报所做的改动

没有场景 JSON 也能使用：任何 `.riv` 都可以通过层级面板加检查器，逐个属性进行编辑。

![Studio 渲染的动画预览](docs/media/studio-anim-preview-v05.gif)

### 功能导览

**布局与你熟悉的编辑器一致**：Studio 沿用了 Rive 官方编辑器的操作模型：提供 **Design / Animate** 模式切换；层级面板在右键菜单中提供 `Expand All` / `Collapse All` / `Deep Expand` / `Deep Collapse`，并带有名称过滤；左侧面板底部是 `Data / Assets / Animations / Agent` 折叠面板；最底部是 `Console / Problems / Changes` 状态栏（Problems 与 `riv_lint` 使用相同的静态检查，点击某条结果会跳转到状态机图中的对应位置）。

**关键帧就建在你期望的地方**：在 Animate 模式下，每个可动画的检查器行都会出现一个菱形关键帧按钮，有三种状态：空心（没有轨道）、蓝色描边（已有动画，但播放头处没有关键帧）、蓝色实心（此处已打关键帧）。点击即可在播放头处打关键帧或删除关键帧。下方的摄影表用于查看和调整已有的内容。

**多画板与快照**：通过标签栏在同一文件的不同画板之间切换，并可保存、恢复或删除命名的编辑快照。快照与撤销/重做是各自独立的历史记录。

![画板标签与快照](docs/media/studio-artboards-v05-en.jpg)

**时间轴 / 摄影表**：按轨道显示关键帧，支持拖动定位、缩放和播放速度控制。可通过框选或 Shift 点击跨轨道选择，整体拖动一组关键帧；使用 Ctrl+C/V 复制粘贴，粘贴位置以播放头为锚点（曲线会一并带过去）。

![时间轴](docs/media/studio-timeline-v05-en.jpg)

![摄影表多选](docs/media/studio-dopesheet-v05-en.jpg)

**贝塞尔曲线编辑器**：选中一段关键帧区间，拖动控制点，或应用 10 种缓动预设之一。任一区间都可以在 hold / 线性 / 三次之间切换。

![曲线编辑器](docs/media/studio-curve-v05-en.jpg)

**状态机图视图**：以节点图的形式显示图层、状态和转换；点击某个转换即可查看其 duration / exitTime / 条件。与 lint 集成：无法到达的状态显示为红色，无条件自转换显示为黄色，播放时当前状态会发光高亮。

![状态机图](docs/media/studio-smgraph-v05-en.jpg)

**状态机试验场**：在浏览器中切换布尔输入、触发 trigger，观察转换的发生过程。

![状态机输入](docs/media/studio-sm-inputs-v05-en.jpg)

**洋葱皮**：以基于距离的不透明度显示前后 0–5 帧的半透明残影，一眼检查运动轨迹。

![洋葱皮](docs/media/studio-onion-v05-en.jpg)

**直接编辑**：在层级面板或画布上选中对象，然后在检查器中编辑位置、旋转、缩放、颜色和文字，并支持撤销/重做。

![检查器编辑](docs/media/studio-edit-v05-en.jpg)

**骨骼叠加与摆姿势**：在画布上方显示骨骼骨架，并跟随播放头变化（拖动时间轴、播放和暂停时都会显示运行时计算出的姿势）；暂停时可拖动以旋转骨骼（FK），并将当前姿势烘焙为关键帧。

![骨骼叠加](docs/media/studio-bones-v05-en.jpg)

**Agent 聊天**：这是双向对话，而不是建议框。你的消息会附带当前选中对象、画板、动画和播放头时间一并发送；AI 通过 `riv_studio_notes` 读取消息，并把结果回复到同一个会话中，你无需离开 Studio 就能看到它改了什么。

![Agent 聊天](docs/media/studio-agent-chat-v05-en.jpg)

## 一键导出

在 Studio 工具栏点击 PNG / APNG / GIF / WebM，即可当场渲染当前动画。快速导出预览时无需经过一次 MCP 往返。

![导出面板](docs/media/studio-export-v05-en.jpg)

## 角色动画

将单张角色 PNG 制作成动作自然的 `.riv`：

- `riv_slice_image` 按多边形切出耳朵、尾巴等部件，`riv_rig_character` 一次调用即可组装完整绑定：包括轴心分组、用于倾斜的无缝双骨头部网格、矢量眼睑眨眼、待机与开心动画，以及一个 `happy` trigger
- 也可以用 `riv_create` 手动组合：图片内嵌、带逐顶点关键帧的网格、使用距离加权蒙皮的骨骼链、IK 约束

## 示例提示词

以下示例基于克隆的仓库。使用 npm 版本时，示例位于全局安装的包内的 `<npm root -g>/rive-mcp-server/samples/`，也可以把路径替换为你自己的 `.riv` 文件。

- 列出 `samples/` 中的 riv 文件，并检查 vehicles.riv
- 将 `curves` 动画渲染为 GIF
- 创建一个夜空中飘落雪花的 riv，并在 studio 中打开
- 为 `characters/cat.png` 做绑定：耳朵和尾巴要能动，点击时要显得开心
- 查看 Studio notes *（在 Studio 界面中输入反馈之后）*
- 为这个文件编写 React 集成代码

## 开发

```bash
npm run build      # vendor runtime assets + tsc
npm run test:e2e   # spawns the real server, calls the tools over JSON-RPC
```

`docs/riv-format.md` 记录了写入器所用 `.riv` 二进制格式的逆向工程成果（typeKeys/propertyKeys 取自随附于 `vendor/rive-defs/defs.json` 的官方 `rive-runtime` 类型定义）。

<a id="limitations"></a>
## 基准测试

[benchmark/](https://github.com/ODU33104/rive-mcp/tree/main/benchmark) 把损坏的文件和场景分别交给 rive-mcp、官方 Web 运行时和官方 CLI 检查。用例、判定标准、原始结果，以及成绩较差的首次运行结果都在其中，一条命令即可重新运行。

## 局限

- 运行时 API 不提供文字段枚举（可以按名称访问）
- GIF 输出不支持透明（会与背景色合成）
- Canvas2D 预览渲染器可能显示文件中并不存在的网格接缝（WebGL/Skia 渲染正常）
- `fill.feather`/`stroke.feather`（矢量模糊）能正确写入 `.riv`，但本服务器的 Canvas2D 预览管线不渲染它，只有 GPU 版 Rive Renderer 支持
- 不生成 Luau 脚本和布局引擎内容（运行时规格仍在变动）
- 截图检测（`riv_ui_detect`）对细微的像素变化很敏感：无损 PNG 重新编码的结果完全相同，但 ±2 的 RGB 噪声就会使大部分矢量面板被重新分类，元素数量可能增加到近三倍。每个纯色填充在输出前都会与截图进行测试渲染，因此保留下来的部分都经过实测、与原图一致。代价是在以照片为主的页面上，保真度优先于可编辑性，大多数元素最终只能以只会淡入的切片形式返回。实测数据及其余局限，请参见 [docs/ui-screenshot-to-prototype.md](docs/ui-screenshot-to-prototype.md)

## 文件访问

工具读取或写入的每个路径都必须位于允许的文件夹内。默认是服务器的工作目录（以 `/` 作为工作目录启动服务器时，为你的主文件夹）。通过 `..`、绝对路径或符号链接离开该目录的路径会被拒绝。要允许其他文件夹，请把 `RIVE_MCP_ROOTS` 设为以 `:` 分隔的列表（Windows 上为 `;`），例如 `claude mcp add --scope user -e RIVE_MCP_ROOTS=/Users/me/designs rive -- npx -y rive-mcp-server`。设置该变量会替换默认值，因此如果仍需要工作目录，请一并加入。

<a id="network-access"></a>
## 网络访问

服务器在本地运行。仅在以下情况下会发出对外请求：

- `riv_asset_search`：Iconify API（`api.iconify.design`）
- `riv_ui_detect` / `riv_ui_prototype` 的 `figmaUrl`：Figma REST API（`api.figma.com`），且仅在服务器环境中设置了 `FIGMA_TOKEN` 时才会发出请求。未设置时不发出任何请求
- `riv_studio` 设置 `share: true`：只读视图，同一局域网内的其他设备可以打开。这是传入的流量，不是对外请求
- 首次执行 `npx -y rive-mcp-server` 时，会从 npm 下载该包

## 常见问题

### 这和 Rive 官方的 MCP 有什么不同？

Rive 自己的 MCP 服务器是其桌面编辑器的一部分，适用于 Windows 和 macOS。使用时必须打开编辑器，AI 修改的是你在编辑器里打开的文件。rive-mcp 不需要编辑器，直接处理 `.riv` 文件，并把文件渲染出来，让 AI 能看到结果。如果你已经在编辑器里设计，就使用官方的服务器。Rive 官方的 CLI 从 Rive 自有的文本格式（RML）生成文件，不需要打开编辑器即可使用。rive-mcp 会打开你已有的 `.riv` 文件进行编辑，并把渲染后的图片返回给 AI，因此适合在需要修改成品文件时使用。

### 能把 SVG 转成 Rive 吗？

可以。`riv_import_svg` 会把 SVG 里的路径、渐变和描边转换为 Rive 的形状，之后你可以再让它加上动效。SVG 中的分组会被展平。

### 能把 Lottie 转成 Rive，或把 Rive 转成 Lottie 吗？

两个方向都可以。`riv_lottie_import` 会导入 Lottie JSON 文件中的形状和关键帧，但不包括文字图层、蒙版和轨道遮罩（mattes）。`riv_export_lottie` 则是反方向转换，并列出无法转换的内容。

### 它能和哪些 AI 应用配合使用？

任何能在你的电脑上启动服务器的 MCP 客户端都可以。安装命令是针对 Claude Code 写的，也在 Codex 上用过。在其他客户端中，把 `npx -y rive-mcp-server` 注册为启动命令即可。

### 商业用途免费吗？

免费。它生成的 `.riv` 文件和代码归你所有，你可以使用和销售。rive-mcp 本身不是开源软件，修改或再分发它需要书面许可。你使用的 AI 应用可能另有费用。

### 我的文件会被上传到什么地方吗？

rive-mcp 在你的电脑上读取和渲染文件，不会上传。只有少数情况下才会联网，例如搜索图标，或读取你提供的 Figma 链接。你的 AI 应用会把什么内容发送给它的模型，取决于该应用本身。

### 这些文件可以在哪里播放？

在使用 Rive 官方运行时的应用和网站中。`riv_preflight` 会检查文件能否在 Web、iOS、Android、Flutter、Unity 和 React Native 上运行。对于 Rive 文档没有说明的情况，它会回答 `unknown`。

### 安装前能先试用吗？

可以。网站上有 Studio（可视化编辑器），浏览器中已打开一个做好的动画。与 AI 对话需要安装后的版本。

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
