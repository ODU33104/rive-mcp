// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
import * as vscode from "vscode";
import { RivEditor, VIEW_TYPE } from "./editor.js";

export function activate(context) {
  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(VIEW_TYPE, new RivEditor(vscode), { supportsMultipleEditorsPerDocument: true })
  );
}
