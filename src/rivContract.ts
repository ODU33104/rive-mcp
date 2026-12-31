// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// riv_contract: .riv の ViewModel / 状態機械input 定義から型付き契約を生成し、
// 旧契約との差分で破壊的変更を検出する。ブラウザ不要の静的解析のみ。
import { readRiv } from "./rivBinary.js";
import { decodeDataBinding } from "./dataBinding.js";

export interface ContractProperty {
  name: string;
  kind: string;
  required: boolean;
  enum?: string;
  viewModel?: string;
}
export interface ContractViewModel { name: string; properties: ContractProperty[] }
export interface ContractEnum { name: string; values: string[] }
export interface ContractInput { name: string; type: "bool" | "number" | "trigger" }
export interface ContractStateMachine { name: string; inputs: ContractInput[] }
export interface ContractArtboard { name: string; stateMachines: ContractStateMachine[]; events?: string[] }
export interface RivContract {
  format: "rive-mcp-contract";
  version: 1;
  file: string;
  viewModels: ContractViewModel[];
  enums: ContractEnum[];
  artboards: ContractArtboard[];
}
export interface ContractChange { breaking: boolean; kind: string; path: string; message: string }
export interface ContractDiff { breaking: boolean; changes: ContractChange[] }

export function buildContract(bytes: Uint8Array, fileName: string): RivContract {
  const dump = readRiv(bytes, { tolerant: true });
  const db = decodeDataBinding(dump);
  const viewModels: ContractViewModel[] = (db?.viewModels ?? []).map((vm) => ({
    name: vm.name,
    properties: vm.properties.map((p) => {
      const out: ContractProperty = { name: p.name, kind: p.kind, required: true };
      if (p.enumIndex != null && db?.enums[p.enumIndex]) out.enum = db.enums[p.enumIndex].name;
      if (p.viewModelReferenceIndex != null && db?.viewModels[p.viewModelReferenceIndex]) {
        out.viewModel = db.viewModels[p.viewModelReferenceIndex].name;
      }
      return out;
    }),
  }));
  const enums: ContractEnum[] = (db?.enums ?? []).map((e) => ({
    name: e.name,
    values: e.values.map((v) => v.key || v.value),
  }));

  // アートボード / 状態機械 / input はオブジェクト列から静的に拾う
  const artboards: ContractArtboard[] = [];
  let ab: ContractArtboard | null = null;
  let sm: ContractStateMachine | null = null;
  let declaring = false;
  for (const o of dump.objects) {
    const name = typeof o.properties.name === "string" ? o.properties.name : "";
    if (o.typeName === "Artboard") {
      ab = { name: name || `Artboard${artboards.length}`, stateMachines: [] };
      artboards.push(ab);
      sm = null;
    } else if (o.typeName === "StateMachine") {
      if (!ab) { ab = { name: "Artboard", stateMachines: [] }; artboards.push(ab); }
      sm = { name: name || `StateMachine${ab.stateMachines.length}`, inputs: [] };
      ab.stateMachines.push(sm);
      declaring = true;
    } else if (declaring && sm && ["StateMachineBool", "StateMachineNumber", "StateMachineTrigger"].includes(o.typeName)) {
      sm.inputs.push({
        name: name || `input${sm.inputs.length}`,
        type: o.typeName === "StateMachineBool" ? "bool" : o.typeName === "StateMachineNumber" ? "number" : "trigger",
      });
    } else if (o.typeName === "StateMachineLayer") {
      declaring = false;
    } else if (ab && name && ["Event", "OpenUrlEvent", "AudioEvent"].includes(o.typeName)) {
      (ab.events ??= []).push(name);
    }
  }
  return { format: "rive-mcp-contract", version: 1, file: fileName, viewModels, enums, artboards };
}

export function parseContract(json: string): RivContract {
  const c = JSON.parse(json) as RivContract;
  if (c.format !== "rive-mcp-contract" || c.version !== 1) {
    throw new Error("Not a rive-mcp contract file (expected format rive-mcp-contract, version 1)");
  }
  c.viewModels ??= []; c.enums ??= []; c.artboards ??= [];
  return c;
}

// ---- 破壊的変更検出 ----
export function diffContracts(oldC: RivContract, newC: RivContract): ContractDiff {
  const changes: ContractChange[] = [];
  const add = (breaking: boolean, kind: string, path: string, message: string) =>
    changes.push({ breaking, kind, path, message });

  const newVms = new Map(newC.viewModels.map((v) => [v.name, v]));
  for (const vm of oldC.viewModels) {
    const nv = newVms.get(vm.name);
    if (!nv) { add(true, "viewmodel-removed", vm.name, `ViewModel "${vm.name}" was removed`); continue; }
    const newProps = new Map(nv.properties.map((p) => [p.name, p]));
    for (const p of vm.properties) {
      const path = `${vm.name}.${p.name}`;
      const np = newProps.get(p.name);
      if (!np) { add(true, "property-removed", path, `Property "${path}" was removed`); continue; }
      if (np.kind !== p.kind || np.enum !== p.enum || np.viewModel !== p.viewModel) {
        add(true, "property-type-changed", path,
          `Property "${path}" changed type ${p.kind}${p.enum ? `(${p.enum})` : ""}${p.viewModel ? `(${p.viewModel})` : ""} -> ${np.kind}${np.enum ? `(${np.enum})` : ""}${np.viewModel ? `(${np.viewModel})` : ""}`);
      }
      if (!p.required && np.required) {
        add(true, "property-became-required", path, `Property "${path}" became required`);
      }
    }
    for (const np of nv.properties) {
      if (!vm.properties.some((p) => p.name === np.name)) {
        add(np.required, "property-added", `${vm.name}.${np.name}`,
          `Property "${vm.name}.${np.name}" was added${np.required ? " as required" : ""}`);
      }
    }
  }
  for (const nv of newC.viewModels) {
    if (!oldC.viewModels.some((v) => v.name === nv.name)) {
      add(false, "viewmodel-added", nv.name, `ViewModel "${nv.name}" was added`);
    }
  }

  const newEnums = new Map(newC.enums.map((e) => [e.name, e]));
  for (const e of oldC.enums) {
    const ne = newEnums.get(e.name);
    if (!ne) { add(true, "enum-removed", e.name, `Enum "${e.name}" was removed`); continue; }
    for (const v of e.values) {
      if (!ne.values.includes(v)) add(true, "enum-value-removed", `${e.name}.${v}`, `Enum value "${e.name}.${v}" was removed`);
    }
    for (const v of ne.values) {
      if (!e.values.includes(v)) add(false, "enum-value-added", `${e.name}.${v}`, `Enum value "${e.name}.${v}" was added`);
    }
  }

  const newAbs = new Map(newC.artboards.map((a) => [a.name, a]));
  for (const ab of oldC.artboards) {
    const na = newAbs.get(ab.name);
    if (!na) { add(true, "artboard-removed", ab.name, `Artboard "${ab.name}" was removed`); continue; }
    const newSms = new Map(na.stateMachines.map((s) => [s.name, s]));
    for (const sm of ab.stateMachines) {
      const path = `${ab.name}/${sm.name}`;
      const ns = newSms.get(sm.name);
      if (!ns) { add(true, "state-machine-removed", path, `State machine "${path}" was removed`); continue; }
      const newInputs = new Map(ns.inputs.map((i) => [i.name, i]));
      for (const i of sm.inputs) {
        const ni = newInputs.get(i.name);
        if (!ni) add(true, "input-removed", `${path}.${i.name}`, `Input "${path}.${i.name}" was removed`);
        else if (ni.type !== i.type) add(true, "input-type-changed", `${path}.${i.name}`, `Input "${path}.${i.name}" changed type ${i.type} -> ${ni.type}`);
      }
      for (const ni of ns.inputs) {
        if (!sm.inputs.some((i) => i.name === ni.name)) add(false, "input-added", `${path}.${ni.name}`, `Input "${path}.${ni.name}" was added`);
      }
    }
    for (const ns of na.stateMachines) {
      if (!ab.stateMachines.some((s) => s.name === ns.name)) add(false, "state-machine-added", `${ab.name}/${ns.name}`, `State machine "${ab.name}/${ns.name}" was added`);
    }
    // 古い契約には events が無い。その場合は比べず、壊れたとは言わない
    for (const e of ab.events ?? []) {
      if (!na.events?.includes(e)) add(true, "event-removed", `${ab.name}.${e}`, `Event "${ab.name}.${e}" was removed`);
    }
    for (const e of na.events ?? []) {
      if (ab.events && !ab.events.includes(e)) add(false, "event-added", `${ab.name}.${e}`, `Event "${ab.name}.${e}" was added`);
    }
  }
  for (const na of newC.artboards) {
    if (!oldC.artboards.some((a) => a.name === na.name)) add(false, "artboard-added", na.name, `Artboard "${na.name}" was added`);
  }
  return { breaking: changes.some((c) => c.breaking), changes };
}

// ---- 型生成 ----
export type ContractLanguage = "typescript" | "swift" | "kotlin" | "dart" | "swiftui" | "kotlin-compose" | "react-native";

const pascal = (s: string) => {
  const p = s.replace(/[^a-zA-Z0-9]+(.)?/g, (_, c: string | undefined) => (c ? c.toUpperCase() : ""));
  const cap = p.charAt(0).toUpperCase() + p.slice(1);
  return /^[0-9]/.test(cap) ? `Rive${cap}` : cap || "Rive";
};
const camel = (s: string) => {
  const p = pascal(s);
  const c = p.charAt(0).toLowerCase() + p.slice(1);
  return /^[0-9]/.test(c) ? `rive${p}` : c;
};
const q = (s: string) => JSON.stringify(s);

function tsType(c: RivContract, p: ContractProperty): string {
  switch (p.kind) {
    case "boolean": return "boolean";
    case "number": case "symbolListIndex": return "number";
    case "string": case "symbol": return "string";
    case "color": return "number"; // ARGB
    case "trigger": return "() => void";
    case "enum": case "enumCustom": case "enumSystem":
      return p.enum ? pascal(p.enum) : "string";
    case "viewModel": return p.viewModel ? pascal(p.viewModel) : "unknown";
    case "list": return "unknown[]";
    default: return "unknown"; // artboard / asset 系
  }
}
function swiftType(p: ContractProperty): string {
  switch (p.kind) {
    case "boolean": return "Bool";
    case "number": return "Double";
    case "symbolListIndex": return "Int";
    case "string": case "symbol": return "String";
    case "color": return "UInt32"; // ARGB
    case "trigger": return "() -> Void";
    case "enum": case "enumCustom": case "enumSystem": return p.enum ? pascal(p.enum) : "String";
    case "viewModel": return p.viewModel ? pascal(p.viewModel) : "Any";
    case "list": return "[Any]";
    default: return "Any";
  }
}
function kotlinType(p: ContractProperty): string {
  switch (p.kind) {
    case "boolean": return "Boolean";
    case "number": return "Double";
    case "symbolListIndex": return "Int";
    case "string": case "symbol": return "String";
    case "color": return "Long"; // ARGB
    case "trigger": return "() -> Unit";
    case "enum": case "enumCustom": case "enumSystem": return p.enum ? pascal(p.enum) : "String";
    case "viewModel": return p.viewModel ? pascal(p.viewModel) : "Any";
    case "list": return "List<Any>";
    default: return "Any";
  }
}
function dartType(p: ContractProperty): string {
  switch (p.kind) {
    case "boolean": return "bool";
    case "number": return "double";
    case "symbolListIndex": return "int";
    case "string": case "symbol": return "String";
    case "color": return "int"; // ARGB
    case "trigger": return "void Function()";
    case "enum": case "enumCustom": case "enumSystem": return p.enum ? pascal(p.enum) : "String";
    case "viewModel": return p.viewModel ? pascal(p.viewModel) : "Object?";
    case "list": return "List<Object?>";
    default: return "Object?";
  }
}

const header = (c: RivContract, comment = "//") =>
  `${comment} Generated by rive-mcp riv_contract from ${c.file}. Do not edit by hand;\n${comment} regenerate and check breaking changes with: rive-mcp contract ${c.file} --check <old-contract.json>`;

export function generateContractCode(c: RivContract, lang: ContractLanguage): string {
  if (lang === "swiftui") return swiftUiSnippet(c);
  if (lang === "kotlin-compose") return kotlinComposeSnippet(c);
  if (lang === "react-native") return reactNativeSnippet(c);
  const out: string[] = [header(c), ""];
  for (const e of c.enums) {
    if (lang === "typescript") {
      out.push(`export type ${pascal(e.name)} = ${e.values.length ? e.values.map(q).join(" | ") : "never"};`, "");
    } else if (lang === "swift") {
      out.push(`enum ${pascal(e.name)}: String {`, ...e.values.map((v) => `    case ${camel(v)} = ${q(v)}`), "}", "");
    } else if (lang === "kotlin") {
      out.push(`enum class ${pascal(e.name)}(val key: String) {`,
        ...e.values.map((v, i) => `    ${pascal(v)}(${q(v)})${i < e.values.length - 1 ? "," : ";"}`), "}", "");
    } else {
      out.push(`enum ${pascal(e.name)} {`, ...e.values.map((v) => `  ${camel(v)},`), "}", "");
    }
  }
  for (const vm of c.viewModels) {
    const name = pascal(vm.name);
    if (lang === "typescript") {
      out.push(`export interface ${name} {`);
      for (const p of vm.properties) out.push(`  ${q(p.name)}${p.required ? "" : "?"}: ${tsType(c, p)};`);
      out.push("}", "");
    } else if (lang === "swift") {
      out.push(`struct ${name} {`);
      for (const p of vm.properties) out.push(`    var ${camel(p.name)}: ${swiftType(p)}${p.required ? "" : "?"}`);
      out.push("}", "");
    } else if (lang === "kotlin") {
      const fields = vm.properties.map((p) => `    val ${camel(p.name)}: ${kotlinType(p)}${p.required ? "" : "?"}`);
      out.push(`data class ${name}(`, ...fields.map((f, i) => f + (i < fields.length - 1 ? "," : "")), ")", "");
    } else {
      out.push(`class ${name} {`);
      for (const p of vm.properties) out.push(`  ${dartType(p)}${p.required || p.kind === "trigger" ? "" : "?"} ${camel(p.name)};`);
      const args = vm.properties.map((p) => `${p.required ? "required " : ""}this.${camel(p.name)}`).join(", ");
      out.push(`  ${name}({${args}});`, "}", "");
    }
  }
  // 状態機械inputの型（ViewModelが無いファイルでも契約になる）
  for (const ab of c.artboards) {
    for (const sm of ab.stateMachines) {
      if (!sm.inputs.length) continue;
      const name = `${pascal(ab.name)}${pascal(sm.name)}Inputs`;
      const t = (i: ContractInput) =>
        lang === "typescript" ? (i.type === "bool" ? "boolean" : i.type === "number" ? "number" : "() => void")
        : lang === "swift" ? (i.type === "bool" ? "Bool" : i.type === "number" ? "Double" : "() -> Void")
        : lang === "kotlin" ? (i.type === "bool" ? "Boolean" : i.type === "number" ? "Double" : "() -> Unit")
        : (i.type === "bool" ? "bool" : i.type === "number" ? "double" : "void Function()");
      if (lang === "typescript") {
        out.push(`export interface ${name} {`, ...sm.inputs.map((i) => `  ${q(i.name)}: ${t(i)};`), "}", "");
      } else if (lang === "swift") {
        out.push(`struct ${name} {`, ...sm.inputs.map((i) => `    var ${camel(i.name)}: ${t(i)}`), "}", "");
      } else if (lang === "kotlin") {
        const fields = sm.inputs.map((i) => `    val ${camel(i.name)}: ${t(i)}`);
        out.push(`data class ${name}(`, ...fields.map((f, i) => f + (i < fields.length - 1 ? "," : "")), ")", "");
      } else {
        out.push(`class ${name} {`,
          ...sm.inputs.map((i) => `  ${t(i)} ${camel(i.name)};`),
          `  ${name}({${sm.inputs.map((i) => `required this.${camel(i.name)}`).join(", ")}});`, "}", "");
      }
    }
  }
  if (!c.viewModels.length && !c.artboards.some((a) => a.stateMachines.some((s) => s.inputs.length))) {
    out.push("// No ViewModels or state-machine inputs found in this file.");
  }
  return out.join("\n").trimEnd() + "\n";
}

function firstAbSm(c: RivContract) {
  const ab = c.artboards[0];
  return { ab, sm: ab?.stateMachines[0] };
}

function swiftUiSnippet(c: RivContract): string {
  const { ab, sm } = firstAbSm(c);
  const vm = c.viewModels[0];
  return `${header(c)}
import SwiftUI
import RiveRuntime

struct RiveContractView: View {
    @StateObject private var rive = RiveViewModel(
        fileName: ${q(c.file.replace(/\.riv$/, ""))}${ab ? `,\n        artboardName: ${q(ab.name)}` : ""}${sm ? `,\n        stateMachineName: ${q(sm.name)}` : ""}
    )

    var body: some View {
        rive.view()
    }

    // Bind values through the generated contract types${vm ? ` (${pascal(vm.name)})` : ""}:
${(vm?.properties ?? []).map((p) => `    // rive.setViewModelProperty(${q(p.name)}, value: /* ${swiftType(p)} */)`).join("\n") || "    // (no ViewModel properties in this file)"}
${(sm?.inputs ?? []).map((i) => `    // input ${q(i.name)}: ${i.type}`).join("\n")}
}
`;
}

function kotlinComposeSnippet(c: RivContract): string {
  const { ab, sm } = firstAbSm(c);
  const vm = c.viewModels[0];
  return `${header(c)}
import androidx.compose.runtime.Composable
import androidx.compose.ui.viewinterop.AndroidView
import app.rive.runtime.kotlin.RiveAnimationView
import app.rive.runtime.kotlin.core.Fit

@Composable
fun RiveContractView() {
    AndroidView(factory = { context ->
        RiveAnimationView(context).apply {
            setRiveResource(
                resId = /* R.raw.${c.file.replace(/\.riv$/, "").replace(/[^a-zA-Z0-9]/g, "_")} */,
                artboardName = ${ab ? q(ab.name) : "null"},
                stateMachineName = ${sm ? q(sm.name) : "null"},
                fit = Fit.CONTAIN,
            )
        }
    })
}

// Bind values through the generated contract types${vm ? ` (${pascal(vm.name)})` : ""}:
${(vm?.properties ?? []).map((p) => `// viewModel.setProperty(${q(p.name)}, /* ${kotlinType(p)} */)`).join("\n") || "// (no ViewModel properties in this file)"}
${(sm?.inputs ?? []).map((i) => `// input ${q(i.name)}: ${i.type}`).join("\n")}
`;
}

function reactNativeSnippet(c: RivContract): string {
  const { ab, sm } = firstAbSm(c);
  const vm = c.viewModels[0];
  return `${header(c)}
import Rive, { Fit } from "rive-react-native";
${vm ? `import type { ${pascal(vm.name)} } from "./${c.file.replace(/\.riv$/, "")}.contract";\n` : ""}
export default function RiveContractView(${vm ? `props: { values: ${pascal(vm.name)} }` : ""}) {
  return (
    <Rive
      resourceName=${q(c.file.replace(/\.riv$/, ""))}
${ab ? `      artboardName=${q(ab.name)}\n` : ""}${sm ? `      stateMachineName=${q(sm.name)}\n` : ""}      fit={Fit.Contain}
      autoplay
    />
  );
}

// Bind values through the generated contract types${vm ? ` (${pascal(vm.name)})` : ""}:
${(vm?.properties ?? []).map((p) => `// setViewModelProperty(${q(p.name)}, /* ${tsType(c, p)} */)`).join("\n") || "// (no ViewModel properties in this file)"}
${(sm?.inputs ?? []).map((i) => `// input ${q(i.name)}: ${i.type}`).join("\n")}
`;
}
