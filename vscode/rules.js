// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rivLint の説明文は日本語なので、英語の画面では規則ごとのこの文を使う。規則を足したらここにも足す（テストが漏れを止める）。
export const RULES = {
  "parse-error": "The file cannot be read to the end",
  "stray-bytes": "There are meaningless bytes between objects. The file was damaged while it was exported or copied",
  "invalid-parent-order": "An object comes before its parent, so the runtime cannot attach it",
  "broken-reference": "Something points to an object, asset, animation or input that is not there",
  "wrong-reference-type": "Something points to an object of the wrong kind",
  "non-finite-value": "A value is not a number",
  "huge-asset": "An embedded image, font or sound is large",
  "preview-unsupported": "This preview cannot draw everything in the file. Check it with the Rive Renderer",
  "unreachable-state": "No transition leads to this state",
  "infinite-loop-risk": "A state goes back to itself with no condition or exit time",
  "unused-input": "Nothing uses this input",
  "blend-heavy-target": "This input rebuilds a lot of vertices every time it changes",
  "dead-easing": "Easing is set on the last keyframe, where it does nothing",
  "motion-teleport": "Something jumps too far in too few frames to be seen",
  "motion-robotic": "Most movement is linear, so speed changes abruptly",
  "motion-no-stagger": "Many objects fade in on the same frame",
  "motion-lopsided-scale": "Only one of scaleX and scaleY is animated",
};
