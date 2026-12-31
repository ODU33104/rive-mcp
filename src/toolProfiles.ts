// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// 公開するツールの絞り込み。ツール定義は毎回モデルの文脈に載るため、用途が決まっている人は減らせるようにする。

export const PROFILE_NAMES = ["core", "creator", "ci", "full"] as const;
export type ProfileName = (typeof PROFILE_NAMES)[number];

const CORE = [
  "riv_quick_create", "riv_create", "riv_edit", "riv_inspect",
  "riv_render_frame", "riv_preview", "riv_critique", "riv_lint",
];

const PROFILES: Record<Exclude<ProfileName, "full">, string[]> = {
  // 作る・直す・見る、の最短の往復
  core: CORE,
  // 素材の取り込み、リグ、書き出し、Studioまで
  creator: [
    ...CORE,
    "riv_list", "riv_dump", "riv_play_state_machine", "riv_render_gif", "riv_render_apng", "riv_render_video",
    "riv_design_tokens", "riv_import_svg", "riv_from_gif", "riv_asset_search", "riv_lottie_import", "riv_slice_image",
    "riv_rig_character", "riv_extract_assets", "riv_ui_detect", "riv_ui_prototype", "riv_optimize", "riv_repair",
    "riv_studio", "riv_studio_notes", "riv_generate_code", "riv_doctor",
  ],
  // 合否と差分だけ。.rivを書き換えるツールは含めない
  ci: [
    "riv_list", "riv_inspect", "riv_lint", "riv_preflight", "riv_perf", "riv_verify", "riv_contract",
    "riv_diff", "riv_visual_diff", "riv_ab_compare", "riv_render_frame", "riv_play_state_machine", "riv_doctor",
  ],
};

export interface ToolProfile {
  name: ProfileName;
  includes(tool: string): boolean;
  warning?: string;
}

/** 未指定はfull。綴り間違いで道具が消えると原因が分かりにくいので、不明な値もfullにして警告を返す */
export function resolveProfile(value: string | undefined): ToolProfile {
  const requested = (value ?? "").trim().toLowerCase();
  if (requested === "" || requested === "full") return { name: "full", includes: () => true };
  if (Object.hasOwn(PROFILES, requested)) {
    const name = requested as Exclude<ProfileName, "full">;
    const tools = new Set(PROFILES[name]);
    return { name, includes: (tool) => tools.has(tool) };
  }
  return {
    name: "full",
    includes: () => true,
    warning: `Unknown RIVE_MCP_PROFILE "${value}". Use one of ${PROFILE_NAMES.join(", ")}. Falling back to full.`,
  };
}

export function profileTools(): Record<string, string[]> {
  return { ...PROFILES };
}
