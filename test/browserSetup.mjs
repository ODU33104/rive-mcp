// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { detectBrowser } from "../dist/browserSetup.js";

function fakeBrowser(root, rel) {
  const p = join(root, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, "");
  return p;
}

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

// Playwright cache layouts: current chrome-linux64, headless shell, and an
// older chrome-linux revision. Newest full Chromium wins.
{
  const home = mkdtempSync(join(tmpdir(), "rive-mcp-pw-"));
  try {
    const cache = join(home, ".cache", "ms-playwright");
    fakeBrowser(cache, "chromium-1200/chrome-linux/chrome");
    fakeBrowser(cache, "chromium_headless_shell-1260/chrome-headless-shell-linux64/chrome-headless-shell");
    const newest = fakeBrowser(cache, "chromium-1260/chrome-linux64/chrome");
    const found = detectBrowser({ PATH: "/nonexistent", HOME: home }, "linux");
    assert.equal(found.found, true);
    assert.equal(found.source, "playwright");
    assert.equal(found.executablePath, newest);

    // Headless shell alone is still a usable browser.
    rmSync(join(cache, "chromium-1260"), { recursive: true });
    rmSync(join(cache, "chromium-1200"), { recursive: true });
    const shell = detectBrowser({ PATH: "/nonexistent", HOME: home }, "linux");
    assert.equal(shell.found, true);
    assert.match(shell.executablePath, /chrome-headless-shell$/);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

// PLAYWRIGHT_BROWSERS_PATH root with a Windows layout, and the macOS cache
// layout with the .app bundle path.
{
  const root = mkdtempSync(join(tmpdir(), "rive-mcp-pw-root-"));
  const home = mkdtempSync(join(tmpdir(), "rive-mcp-pw-home-"));
  try {
    const win = fakeBrowser(root, "chromium-1260/chrome-win64/chrome.exe");
    const fromEnv = detectBrowser(
      { PATH: "/nonexistent", HOME: "/nonexistent", PLAYWRIGHT_BROWSERS_PATH: root }, "linux");
    assert.equal(fromEnv.executablePath, win);

    const mac = fakeBrowser(home,
      "Library/Caches/ms-playwright/chromium-1260/chrome-mac/Chromium.app/Contents/MacOS/Chromium");
    const fromMac = detectBrowser({ PATH: "/nonexistent", HOME: home }, "darwin");
    assert.equal(fromMac.executablePath, mac);
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(home, { recursive: true, force: true });
  }
}

console.log("BROWSER_SETUP_PASS");
