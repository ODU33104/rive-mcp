# Changelog

All notable changes to rive-mcp are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/); versions follow
[Semantic Versioning](https://semver.org/) as far as a pre-1.0 project can.

## [Unreleased]

### Added

- **`riv_from_gif`: hand over a GIF, get back a Rive file you can touch and
  edit.** The GIF is traced into vector pieces with keyframes, with holes,
  gradients and color changes. The calmest part becomes the idle loop and a
  tap plays the original motion. `lookX`/`lookY` turn the artwork with depth,
  `apart` pulls the pieces apart, and each color can be changed through a
  ViewModel. Before anything is written, the result is rendered in the
  official runtime and compared with the GIF frame by frame. Artwork it cannot
  reproduce is refused with the reason. It suits flat, cartoon-style
  animation, not footage; very small pixel art is often refused. Runs locally,
  with no AI model and no upload.
- **`riv_preview`: a player inside the chat.** Clients that support MCP Apps
  show the `.riv` with play, scrub, inputs, ViewModel values and pointer
  input. Going back in time replays what you did, so the same moment always
  shows the same picture. `riv_create`, `riv_quick_create` and `riv_critique`
  open the same player; for `riv_critique`, clicking a filmstrip frame jumps
  to that moment. Other clients get text and a still image. The runtime is
  bundled and nothing is loaded from the network. Where WebAssembly is
  blocked, frames rendered on your machine are shown instead.
- **`RIVE_MCP_PROFILE=core|creator|ci|full`** limits which tools are exposed.
  `core` has 8 tools and takes under 4,000 tokens. The default is still
  `full`.
- `RIVE_MCP_UI=on|off` forces the in-chat player on or off.
- Structured output (`structuredContent` with an `outputSchema`) for
  `riv_inspect`, `riv_dump`, `riv_preflight`, `riv_perf`, `riv_lint`,
  `riv_verify`, `riv_contract`, `riv_diff` and `riv_doctor`. The text output is
  unchanged.
- **`scope` on `riv_edit`: change one thing and nothing else.** Name the
  animations, the time range or the area of the artboard you mean to change.
  The file before and after the edit is rendered and compared pixel by pixel.
  If anything outside the scope moved, nothing is written, and you get a list
  of where it changed with a diff image. `riv_visual_diff` takes the same
  `scope`, so files changed by other means can be checked too. Cases that were
  not compared, such as pointer input, are listed in the result.
- **A benchmark you can run again** in `benchmark/`: broken files, broken
  scenes, breaking changes and edits that leak, checked with rive-mcp, the
  official web runtime and the official CLI. Inputs, criteria and raw results
  are included.
- **A VS Code extension** in `vscode/`: open a `.riv` to play it, change its
  inputs and see what is broken in it. It reloads when the file changes. It is
  not on the Marketplace yet; `vscode/README.md` explains how to build it.
- The translated READMEs list `riv_verify` and `riv_contract`.
- Seven characters: `shiba-buddy`, `chick-buddy`, `otter-buddy`,
  `koala-buddy`, `seal-buddy`, `redpanda-buddy` and `sheep-buddy`. That makes
  70 templates.

### Changed

- The existing characters are redrawn or adjusted, with new eyes, softer
  shapes and more to do in the idle loop. The fox, robot, jellyfish, cat and
  butterfly are new drawings.
- The UI and scene templates are redrawn, and scenes have more depth and
  movement.
- Template ids, artboard and animation names and the `play` input are the
  same. Internal object ids and some loop lengths changed, so an edit script
  that targets a shape inside a template may need updating. `progress-ring`
  has extra animations for its finished state, and `shopping-cart` starts
  with a `preview` animation.

### Fixed

- The GitHub Action's comment named the wrong artifact when `artifact-name`
  was set.
- The GitHub Action failed the check when the report could not be uploaded, for
  example when the artifact storage quota was used up. The result now depends
  only on the `.riv` files.
- **`riv_create` accepted some broken scenes without a word.** An unknown
  shape type was drawn as a triangle, and an invalid colour or a non-numeric
  size was written into the file. These are errors now, with the path of the
  value. Repeated ids, states that can never be reached, keyframes after the
  end of the animation, and shapes with no fill and no stroke give a warning.
- **The contract did not cover Rive Events.** Renaming or removing an event
  that the app listens to passed the check. It is a breaking change now.
  Baselines written by earlier versions keep passing; write a new baseline to
  start tracking events.
- **Messages from `riv_lint`, `riv_verify`, `riv_perf` and a few other tools
  were in Japanese only.** They are in English now. Rule names are unchanged.
- The GitHub Action's comment said FAIL without a reason when a file could not
  be read. It now shows the reason, and errors come before warnings.
- `riv_verify` warned about a dead end on layers with just one animation and
  on states that Any State can leave, and warned twice when a file has no
  state machine.
- **`riv_verify` and `riv_lint` missed many damaged files.** They now report
  files that were cut short, stray zero bytes, numbers that are NaN or
  infinite, and references to an animation, input, artboard, text style or
  other object that does not exist.
- **One broken file could make the next, healthy file fail.** The rendering
  page stayed in a bad state after a crash until the server was restarted. A
  page that failed is no longer reused, and a call that fails on a page used
  before is tried once more on a clean one.
- **A file whose objects are each other's parent hung the server.** It is
  refused before it is opened, and inspecting or playing a file now has a
  60-second limit.
- `riv_edit` with `op: "setKeyframes"`:
  - `mode: "add"` appended keyframes after the last one. A keyframe in the
    middle of a track had no effect, or broke the motion around it. Keyframes
    now go in frame order, and adding to an existing frame replaces it.
  - Editing a track a second time after adding an eased keyframe could leave
    the old keyframes in place.
  - In files where one object has several animated properties, as the Rive
    editor writes them, only the first was found and a duplicate track was
    added for the others.
  - In artboards that contain data binds, the wrong object could be targeted.
- Studio gallery: choosing "Create editable project" (or downloading again) right after a download no longer fails with HTTP 429. The request now waits for the previous validation to finish.
- Studio gallery: the result of importing settings no longer disappears when a preview finishes loading a moment later.

## [0.17.1] - 2026-12-31

### Fixed

- **`riv_verify` and `riv_lint` no longer fail healthy editor-made files.**
  Rive resolves parents after every object is loaded, so an object may come
  before its parent. That order was reported as `invalid-parent-order`, which
  failed every file exported from the Rive editor that we tried, including the
  official samples. Only real parent loops are reported now.
- Listener events that point into a nested artboard, and references to
  Event subtypes, are followed correctly by lint, edit, optimize and repair.
  Removing or reordering objects in a nested artboard keeps the events of the
  artboards that use it.
- Two states sharing an animation, one of them unreachable, is a warning
  instead of an error.
- A file that cannot be parsed gives a one-line reason instead of a stack
  trace.
- **GitHub Action**: works on Windows runners, no longer overwrites the report
  of another file with the same name in a different folder, uses the
  rive-mcp version the action was released with, and shows why a contract
  check could not run.

### Added

- GitHub Action input `artifact-name`, for running the action more than once
  in a workflow.
- CI on Linux and Windows for every pull request. It also runs the action on
  the sample files and checks that a broken file is rejected.

## [0.17.0] - 2026-12-31

### Added

- **`riv_contract`**: typed contracts from ViewModel and state-machine input
  definitions. Generates TypeScript / Swift / Kotlin / Dart types plus
  SwiftUI / Kotlin / React Native snippets, writes a contract JSON, and
  diffs future versions against it to detect breaking changes (removals,
  type changes, newly required properties). CLI:
  `rive-mcp contract <file.riv> [--check baseline.json]` returns exit code
  0/1 for CI. `riv_generate_code` gained SwiftUI / Kotlin / React Native,
  the local Studio gained a Contract tab, and the GitHub Action can check
  contract baselines on pull requests. See
  [docs/contract.md](./docs/contract.md).

### Fixed

- Browser detection now finds the Chromium that `doctor --fix` / `setup`
  installs. Current Playwright layouts (`chrome-linux64`,
  `chrome-headless-shell-*`) were missed, so `riv_verify` and rendering
  reported no browser right after a successful setup. Detection now scans
  the Playwright cache (including `PLAYWRIGHT_BROWSERS_PATH`) instead of
  matching a fixed list of directory names.

## [0.16.1] - 2026-12-31

### Added

- **GitHub Action** (`action.yml`): verify every `.riv` in a repository with
  `riv_verify`, post the result as a pull-request comment, and upload the
  HTML/JSON reports, representative frames and a "Verified by rive-mcp"
  badge as an artifact. See [docs/github-action.md](./docs/github-action.md).
- **Studio verification panel**: the local Studio gained a Verify tab that
  runs `riv_verify` on the open file and shows reached states, findings and
  representative frames in place.

## [0.16.0] - 2026-12-31

Verified Rive の第一歩です。信頼まわりの整備と、状態機械の検証 `riv_verify` をまとめて出します。

### Added

- **`riv_verify`**: state-machine verification. Explores input combinations
  (bounded, seeded, deterministic), records reached states, saves
  representative frames plus an HTML/JSON report, and detects
  unreachable/dead-end states, unconditional self-transitions, non-finite
  values, flicker and performance-budget overruns. Also available as a CLI
  (`rive-mcp verify <file.riv>`) returning exit code 0/1 for CI. Dynamic
  exploration needs a browser; without one it is reported as skipped, never
  silently passed. ViewModel properties are analysed statically but not yet
  driven during exploration.


### Changed

- **License: FSL-1.1-MIT (Fair Source).** The custom freeware terms are gone.
  Use, copy, modify and redistribute freely, including commercially, for any
  purpose other than a competing product or service. Each version becomes
  available under the MIT license two years after release. Generated `.riv`
  files and integration code remain unrestricted. CONTRIBUTING.md added.
- Source-file headers are now the standard two-line SPDX form; the previous
  AI-directed notices and provenance markers were removed from every file.
- Tool descriptions compressed (tool-definition size down by roughly a third)
  and every tool now carries MCP annotations
  (`readOnlyHint` / `destructiveHint` / `idempotentHint` / `openWorldHint`).
- One-command setup: `npx -y rive-mcp-server setup` checks the environment
  and installs Chromium only if no browser is found. `doctor --fix` does the
  same repair step; doctor now detects system Chrome/Edge and Playwright's
  Chromium and reports a single next step when none is found.

### Updated

- `@modelcontextprotocol/sdk` 1.12 → 1.32, `zod` 3.25 → 4.6,
  `playwright-core` → 1.66, `@rive-app/canvas(-advanced)` → 2.61,
  TypeScript → 5.9.

## [0.15.0] - 2026-12-26

- 61 editable vector templates with customization and runtime validation.
- Standalone local Studio (no MCP client required) with template gallery.
- Custom templates and template composition in `riv_quick_create`.

## [0.14.0] - 2026-12-22

- Release published to npm and Glama; project website verified.

## [0.13.1] - 2026-12-11

- First-experience work: templates, Studio onboarding, release validation.

Earlier releases are recorded in the
[GitHub releases](https://github.com/ODU33104/rive-mcp/releases) history.
