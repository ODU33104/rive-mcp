# Changelog

All notable changes to rive-mcp are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/); versions follow
[Semantic Versioning](https://semver.org/) as far as a pre-1.0 project can.

## [Unreleased]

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

## [0.15.1] - Unreleased

The "trust" release: same tools, fewer reasons to hesitate. See
[docs/ROADMAP.md](./docs/ROADMAP.md) for where this is heading ("Verified Rive").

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
