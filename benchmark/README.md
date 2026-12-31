# Benchmark

What do the tools say when a `.riv` file, or the scene it is made from, is
broken? I run the same inputs through three of them:

- **rive-mcp**: `riv_verify`, `riv_create`, `riv_contract`, `riv_edit`
- **the official web runtime**, `@rive-app/canvas` 2.61.0: does the file open
  and play without an error?
- **the official Rive CLI** 1.16.0: `rive <project> --verify`

I wrote rive-mcp and I chose the cases, so read the numbers with that in mind.
The inputs, the criteria and the raw output are all here.

## Results

| Task | Input | Web runtime | Official CLI | rive-mcp |
|---|---|---|---|---|
| Broken `.riv` files are reported | 50 files | 25 | not supported | 50 |
| The same, on files and faults added later | 27 files | 7 | not supported | 27 |
| Healthy `.riv` files are accepted | 19 files | 19 | not supported | 19 |
| Mistakes in a scene source are reported | 12 scenes | – | 9 | 12 |
| Correct scene sources are accepted | 2 scenes | – | 2 | 2 |
| Changes that break the app are reported | 7 changes | – | – | 7 |
| Harmless changes are accepted | 4 changes | – | – | 4 |
| Edits that leak outside their scope are refused | 3 edits | – | – | 3 |
| Edits that stay inside are written | 3 edits | – | – | 3 |

"–" means the tool has no such check, so it was not run.

### rive-mcp did not start at 100%

| Task | First run | Now |
|---|---|---|
| Broken files, 50 | 30 | 50 |
| Files and faults added later, 27 | 23 | 27 |
| Mistakes in a scene source, 12 | 5 | 12 |

I fixed what the first runs missed, so "now" shows that known faults stay
caught. It does not predict how rive-mcp does on faults nobody has listed. The
closest thing to that is the first run on the 27 added files: 23. The files
missed in the first runs on `.riv` files are listed in `first-run.json`.

### How to read the other columns

- The web runtime is made to play files, not to judge them. It skips what it
  does not understand, which is often the right thing in an app. Its column
  shows how much you would notice by just opening the file.
- The official CLI reads Rive's source projects and refuses built `.riv` files,
  so it has no result for those rows. The three scenes it accepts are a state
  that can never be reached, a key after the end of the animation and a shape
  with no paint. They are valid Rive files. rive-mcp warns because they are
  rarely what you meant.
- In 1.16.0, `--verify` works without an account, and writing a `.riv` needs
  `rive login`. rive-mcp does both on your machine without an account.

## Criteria

- **Broken file, reported**: the tool gives at least one error. A warning
  does not count. For the web runtime, a load error, an exception or a crash
  counts.
- **Healthy file, accepted**: no error.
- **Scene source, reported**: an error, or a warning about the scene.
- **Change or edit, reported**: the contract check calls it breaking, or
  `riv_edit` refuses to write the file.

Each broken file is a healthy one with a single fault: the end cut off, 16
bytes zeroed, a reference to an object that does not exist, two objects that
are each other's parent, a NaN position and so on. `cases.mjs` and
`authoring.mjs` hold every case with a one-line description.

## Run it again

```
npm ci
npm run build
npm run benchmark -- --check
```

This takes about two minutes, needs Chrome, Edge or Chromium, and says whether
every verdict matches `results.json`. Set `RIVE_CLI` to the path of the
official CLI to include that column. Add `--cli` to run `rive-mcp verify` once
per file instead of using a running server.

If a case is unfair or missing, please open an issue or a pull request.
