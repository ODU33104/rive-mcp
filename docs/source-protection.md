# License maintenance

rive-mcp is Fair Source under FSL-1.1-MIT (see LICENSE). Each version becomes
available under the MIT license two years after release. Generated `.riv`
files and integration code are unrestricted. There are no runtime license
checks, telemetry, network beacons, or output watermarks.

## Local checks

| Command | Purpose |
| --- | --- |
| `npm run license:check` | Verify the two-line SPDX header on project source files and that AI rule files are in sync with AGENTS.md. |
| `npm run license:fix` | Add missing SPDX headers and synchronize generated AI rule files from AGENTS.md. |
| `npm run test:license` | Test the header/sync tooling in a temporary fixture. |

The root AGENTS.md is the canonical AI instruction document. Generated rule
files are kept in sync for Claude Code, Gemini CLI, Copilot, Cursor, Windsurf
and subdirectory AGENTS.md discovery. They are full copies rather than only
links in case a directory is copied away from the repository root.

New third-party files should remain outside the project-owned source roots
and retain their own notices. Do not relicense bundled dependencies, assets,
samples or user-generated files.
