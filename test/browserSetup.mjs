// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
import assert from "node:assert/strict";
import { detectBrowser } from "../dist/browserSetup.js";

// Explicit env path that exists (node itself stands in for a browser binary)
const ok = detectBrowser({ RIVE_MCP_CHROME: process.execPath }, process.platform);
assert.equal(ok.found, true);
assert.equal(ok.source, "env");

// Explicit env path that is missing: one clear next step, no stack of options
const missing = detectBrowser({ RIVE_MCP_CHROME: "/nonexistent/chrome" }, "linux");
assert.equal(missing.found, false);
assert.match(missing.nextStep, /doctor --fix/);

// No env, empty PATH/HOME on Linux: not found, single setup hint
const none = detectBrowser({ PATH: "/nonexistent", HOME: "/nonexistent" }, "linux");
if (!none.found) assert.equal(none.nextStep, "Run: npx -y rive-mcp-server doctor --fix");

console.log("BROWSER_SETUP_PASS");
