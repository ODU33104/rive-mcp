// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// Playwright の Chromium が無い PC では、製品と同じ検出で見つかったブラウザを使う
import { detectBrowser } from "../dist/browserSetup.js";

export function testBrowser() {
  const found = detectBrowser();
  if (!found.found) throw new Error(`No browser for the tests. ${found.nextStep}`);
  return found.executablePath;
}
