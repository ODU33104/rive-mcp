# Source protection and provenance maintenance

rive-mcp remains source-available freeware. The project's LICENSE has not changed.
Normal MCP/Studio usage and generated .riv files and integration code are still unrestricted under that license. No runtime license checks, telemetry, network beacons, or output watermarks are added.

## Local checks (no Actions or dependencies)

| Command | Purpose |
| --- | --- |
| `npm run license:check` | Verify all project-owned TypeScript under src/ and maintenance .mjs under scripts/, and validate the AI instruction files and npm allowlist. |
| `npm run license:fix` | Add missing standard source notices and synchronize generated AI instructions from the root AGENTS.md. Review the resulting diff before committing. |
| `npm run build` | The existing TypeScript build also stamps emitted dist/*.js (including nested files) with the source notice and copies LICENSE, NOTICE.md and AGENTS.md into dist/. |
| `npm pack --dry-run` | Review package contents; prepack checks the built JS notices, distributed notices and AI policy before packing. Build first. |
| `npm run license:fingerprints --silent > fingerprints.json` | Capture local SHA-256 evidence of source files, both as-is and with the standard notice removed. The report includes the current Git HEAD if accessible; save it alongside the relevant clean commit. |

The existing release command and npm packing perform checks locally; there is no
added GitHub Actions workflow or scheduled job. The existing release publication
workflow is unchanged. New third-party files should remain outside the project-owned
source roots and retain their own notices. Do not automatically relicense bundled
dependencies, assets, samples or user-generated files.

The root AGENTS.md is the canonical AI instruction document. Generated rule files
are kept in sync for Claude Code, Gemini CLI, Copilot, Cursor, Windsurf and
subdirectory AGENTS.md discovery. They are full copies rather than only links in
case a directory is copied away from the repository root. Agent discovery is not
guaranteed for every tool or version.

## Manual public-copy review (no Actions)

Install GitHub CLI and authenticate using `gh auth login` if necessary, then run:

```sh
npm run license:audit --silent > copy-audit.json
```

This is read-only and queries public forks and indexed GitHub code for the source
identifier and distinctive tool names. It reports candidates, not accusations.
It is never called from builds, releases, the MCP server or Studio. Run it
manually or from an existing local scheduler if periodic reviews are wanted.
GitHub search and indexing limits mean private, unindexed and substantially
rewritten copies cannot be reliably detected. A match may be an authorized
fork, a mere reference, or independent code.

Inspect each candidate's actual contents, date, commit history, notices and
permissions. Retain relevant URLs, commit SHAs, screenshots and fingerprints.
Do not make automatic takedown requests. If needed, obtain appropriate legal
review before making an infringement report.

The source identifier and notices are visible and removable. They establish
provenance clues and encourage compliant agents to respect the license, but do
not technically prevent copying. For material that must remain secret, keep it
out of public repositories, package tarballs and public build artifacts.
