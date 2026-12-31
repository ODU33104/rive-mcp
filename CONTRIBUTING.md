# Contributing to rive-mcp

Thanks for helping. rive-mcp is Fair Source software under the Functional
Source License 1.1 (MIT Future License), `FSL-1.1-MIT` — see LICENSE.
Each version becomes MIT two years after release.

## How to contribute

1. Fork the repository and create a branch from `main`.
2. Make your change. Keep it focused: one concern per pull request.
3. Run the build and the tests relevant to your change
   (`npm run build`, `npm run test:e2e`, plus any specific `test:*` scripts).
4. Open a pull request describing what changed, why, and how you verified it.
   Japanese or English is fine.

New source files under `src/` and `scripts/` carry this header
(`npm run license:fix` adds it, `npm run license:check` verifies it):

```text
// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
```

## Contribution terms

By submitting a contribution (pull request, patch, or other material you
intend for inclusion in this project), you agree that:

- Your contribution is provided under the same terms as the project
  (FSL-1.1-MIT, including the future MIT grant for each version), and
- You grant the project maintainer a perpetual, worldwide, royalty-free right
  to use, reproduce, modify and distribute your contribution as part of the
  project, including under future license terms the project may adopt
  (for example, the scheduled MIT conversion, or a successor Fair Source
  license), so the project never needs to re-collect permission from every
  contributor to evolve its licensing, and
- You have the right to submit the contribution (it is your own work, or you
  have permission to submit it under these terms), and it does not knowingly
  include material that conflicts with these terms.

You keep the copyright in your contribution. This is a license grant, not an
assignment.

## Generated output

The `.riv` files and integration code rive-mcp generates are unrestricted
for everyone, including contributors. Nothing in these terms changes that.
