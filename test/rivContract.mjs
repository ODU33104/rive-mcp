// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
import { readFileSync, writeFileSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { buildContract, diffContracts, generateContractCode, parseContract } from "../dist/rivContract.js";

let passed = 0;
const check = (name, cond) => {
  if (!cond) { console.error("FAIL", name); process.exit(1); }
  passed++; console.log("PASS", name);
};

const bytes = readFileSync("samples/ref/multitouch.riv");
const contract = buildContract(bytes, "multitouch.riv");
check("viewModels extracted", contract.viewModels.length === 2);
check("property kind", contract.viewModels[0].properties[0].kind === "boolean");
check("viewModel reference resolved", contract.viewModels[1].properties[0].viewModel === "hover");

// 4言語生成
const ts = generateContractCode(contract, "typescript");
check("ts interface", ts.includes("export interface Hover") && ts.includes('"isHovered": boolean'));
check("ts viewmodel ref", ts.includes('"hover-2": Hover'));
check("swift struct", generateContractCode(contract, "swift").includes("var isHovered: Bool"));
check("kotlin data class", generateContractCode(contract, "kotlin").includes("data class Hover("));
check("dart class", generateContractCode(contract, "dart").includes("class Hover {"));
check("swiftui snippet", generateContractCode(contract, "swiftui").includes("import SwiftUI"));
check("kotlin-compose snippet", generateContractCode(contract, "kotlin-compose").includes("@Composable"));
check("react-native snippet", generateContractCode(contract, "react-native").includes("rive-react-native"));

// 決定性
check("deterministic contract", JSON.stringify(buildContract(bytes, "multitouch.riv")) === JSON.stringify(contract));
check("deterministic code", generateContractCode(contract, "typescript") === ts);
check("contract JSON round-trip", parseContract(JSON.stringify(contract)).viewModels.length === 2);

// 破壊的変更検出
const clone = () => JSON.parse(JSON.stringify(contract));
let c = clone(); c.viewModels[0].properties = [];
check("property removal is breaking", diffContracts(contract, c).breaking);
c = clone(); c.viewModels[0].properties[0].kind = "number";
check("type change is breaking", diffContracts(contract, c).breaking);
c = clone(); c.viewModels = c.viewModels.slice(1);
check("viewmodel removal is breaking", diffContracts(contract, c).breaking);
c = clone(); c.viewModels[0].properties.push({ name: "extra", kind: "string", required: false });
check("optional addition is not breaking", !diffContracts(contract, c).breaking);
c = clone(); c.viewModels[0].properties.push({ name: "extra", kind: "string", required: true });
check("required addition is breaking", diffContracts(contract, c).breaking);
const oldOptional = clone(); oldOptional.viewModels[0].properties[0].required = false;
check("became required is breaking", diffContracts(oldOptional, contract).breaking);
check("identical is not breaking", !diffContracts(contract, clone()).breaking);

// enum / input の差分
const withEnum = clone();
withEnum.enums = [{ name: "State", values: ["idle", "done"] }];
withEnum.artboards = [{ name: "Main", stateMachines: [{ name: "SM", inputs: [{ name: "go", type: "trigger" }] }] }];
const enumRemoved = JSON.parse(JSON.stringify(withEnum));
enumRemoved.enums[0].values = ["idle"];
check("enum value removal is breaking", diffContracts(withEnum, enumRemoved).breaking);
const inputRemoved = JSON.parse(JSON.stringify(withEnum));
inputRemoved.artboards[0].stateMachines[0].inputs = [];
check("input removal is breaking", diffContracts(withEnum, inputRemoved).breaking);
const rating = buildContract(readFileSync("samples/ref/rating.riv"), "rating.riv");
check("events are part of the contract", rating.artboards[0].events?.length === 1);
const eventRenamed = JSON.parse(JSON.stringify(rating)); eventRenamed.artboards[0].events = ["other"];
check("event rename is breaking", diffContracts(rating, eventRenamed).breaking);
const beforeEvents = JSON.parse(JSON.stringify(rating)); delete beforeEvents.artboards[0].events;
check("baselines written before events were tracked still pass", !diffContracts(beforeEvents, rating).breaking);
check("enum codegen", generateContractCode(withEnum, "typescript").includes('export type State = "idle" | "done"'));

// CLI 終了コード
writeFileSync("test-contract-baseline.json", JSON.stringify(contract));
let r = spawnSync("node", ["dist/index.js", "contract", "samples/ref/multitouch.riv", "--check", "test-contract-baseline.json"], { encoding: "utf8" });
check("CLI pass exit 0", r.status === 0 && r.stdout.includes("PASS"));
const brokenBaseline = clone();
brokenBaseline.viewModels[0].properties.push({ name: "gone", kind: "string", required: true });
writeFileSync("test-contract-baseline.json", JSON.stringify(brokenBaseline));
r = spawnSync("node", ["dist/index.js", "contract", "samples/ref/multitouch.riv", "--check", "test-contract-baseline.json"], { encoding: "utf8" });
check("CLI breaking exit 1", r.status === 1 && r.stdout.includes("BREAKING"));
rmSync("test-contract-baseline.json");

console.log(`rivContract: ${passed} checks passed`);
