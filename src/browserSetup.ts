// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// Browser discovery for the headless renderer, plus one-command setup:
// detect an existing Chromium/Chrome/Edge, or install Playwright's Chromium.
import { existsSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";

export interface BrowserDetection {
  found: boolean;
  executablePath?: string;
  source?: "env" | "playwright" | "system";
  nextStep?: string;
}

const SETUP_HINT = "Run: npx -y rive-mcp-server doctor --fix";

// Executable names inside a Playwright browser directory. The subdirectory
// name varies by Playwright version and OS (chrome-linux, chrome-linux64,
// chrome-win64, chrome-mac, chrome-headless-shell-linux64, ...), so scan
// whatever subdirectories exist instead of hard-coding them.
const PLAYWRIGHT_EXE_NAMES = [
  "chrome.exe",
  "chrome",
  "chrome-headless-shell.exe",
  "chrome-headless-shell",
  "headless_shell",
  "Chromium.app/Contents/MacOS/Chromium",
];

function listDirs(dir: string): string[] {
  try {
    return readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name);
  } catch {
    return [];
  }
}

function playwrightChromium(env: NodeJS.ProcessEnv): string | null {
  const roots = [
    env.PLAYWRIGHT_BROWSERS_PATH,
    env.LOCALAPPDATA && join(env.LOCALAPPDATA, "ms-playwright"),
    env.HOME && join(env.HOME, ".cache", "ms-playwright"),
    env.HOME && join(env.HOME, "Library", "Caches", "ms-playwright"),
  ].filter(Boolean) as string[];
  for (const root of roots) {
    if (!existsSync(root)) continue;
    const entries = listDirs(root);
    // Full Chromium first, then the headless shell; newest revision first.
    for (const prefix of ["chromium-", "chromium_headless_shell-"]) {
      const revs = entries
        .filter((d) => new RegExp(`^${prefix}\\d+$`).test(d))
        .sort((a, b) => Number(b.slice(prefix.length)) - Number(a.slice(prefix.length)));
      for (const rev of revs) {
        const subs = listDirs(join(root, rev))
          .sort((a, b) => Number(b.includes("64")) - Number(a.includes("64")) || a.localeCompare(b));
        for (const sub of subs) {
          for (const exe of PLAYWRIGHT_EXE_NAMES) {
            const p = join(root, rev, sub, exe);
            if (existsSync(p)) return p;
          }
        }
      }
    }
  }
  return null;
}

function systemBrowsers(platform: string, env: NodeJS.ProcessEnv): string[] {
  if (platform === "win32") {
    const pf = env.ProgramFiles ?? "C:\\Program Files";
    const pf86 = env["ProgramFiles(x86)"] ?? "C:\\Program Files (x86)";
    const local = env.LOCALAPPDATA ?? "";
    return [
      join(pf, "Google\\Chrome\\Application\\chrome.exe"),
      join(pf86, "Google\\Chrome\\Application\\chrome.exe"),
      local && join(local, "Google\\Chrome\\Application\\chrome.exe"),
      join(pf, "Microsoft\\Edge\\Application\\msedge.exe"),
      join(pf86, "Microsoft\\Edge\\Application\\msedge.exe"),
    ].filter(Boolean) as string[];
  }
  if (platform === "darwin") {
    return [
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
      "/Applications/Chromium.app/Contents/MacOS/Chromium",
    ];
  }
  const pathDirs = (env.PATH ?? "").split(":");
  const names = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge"];
  return [
    ...names.flatMap((n) => pathDirs.map((d) => join(d, n))),
    "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/snap/bin/chromium",
  ];
}

export function detectBrowser(
  env: NodeJS.ProcessEnv = process.env,
  platform: string = process.platform,
): BrowserDetection {
  if (env.RIVE_MCP_CHROME) {
    return existsSync(env.RIVE_MCP_CHROME)
      ? { found: true, executablePath: env.RIVE_MCP_CHROME, source: "env" }
      : { found: false, nextStep: "RIVE_MCP_CHROME points to a missing file. Fix it, or unset it and run: npx -y rive-mcp-server doctor --fix" };
  }
  const pw = playwrightChromium(env);
  if (pw) return { found: true, executablePath: pw, source: "playwright" };
  for (const candidate of systemBrowsers(platform, env)) {
    if (existsSync(candidate)) return { found: true, executablePath: candidate, source: "system" };
  }
  return { found: false, nextStep: SETUP_HINT };
}

/** Install Playwright's Chromium using the bundled playwright-core CLI. */
export function installChromium(): Promise<{ ok: boolean; message: string }> {
  const here = dirname(fileURLToPath(import.meta.url));
  const cli = join(here, "..", "node_modules", "playwright-core", "cli.js");
  if (!existsSync(cli)) {
    return Promise.resolve({ ok: false, message: "playwright-core CLI not found. Reinstall rive-mcp-server, then run: npx -y rive-mcp-server doctor --fix" });
  }
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [cli, "install", "chromium"], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    let tail = "";
    const keep = (d: Buffer) => { tail = (tail + d.toString()).slice(-2000); };
    child.stdout.on("data", keep);
    child.stderr.on("data", keep);
    child.on("error", (e) => resolve({ ok: false, message: `Chromium install failed to start: ${e.message}. Next step: install Google Chrome or Microsoft Edge, then re-run doctor.` }));
    child.on("close", (code) => {
      if (code === 0) resolve({ ok: true, message: "Chromium installed." });
      else resolve({ ok: false, message: `Chromium install failed (exit ${code}). Next step: install Google Chrome or Microsoft Edge, then re-run doctor.\n${tail.trim().split("\n").slice(-3).join("\n")}` });
    });
  });
}
