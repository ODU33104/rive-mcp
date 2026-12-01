// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
// Gallery settings import. This function is serialized into the gallery page
// (studioGalleryHtml.ts uses Function.prototype.toString), so it must stay
// self-contained: no imports and no references to module-level symbols.
export interface GalleryPreset {
  template: string;
  color: string;
  theme: string;
  mood?: string;
  speed: number;
  scale: number;
  width: number;
  height: number;
}

export interface GalleryImportResult {
  error: string;
  favorites: string[];
  presets: Record<string, GalleryPreset>;
  added: number;
  skipped: number;
  conflicts: string[];
  invalid: number;
  unknown: number;
}

export function importGalleryPreferences(
  text: unknown,
  knownIds: string[],
  existing: { favorites: string[]; presets: Record<string, GalleryPreset> },
): GalleryImportResult {
  const MAX_BYTES = 262144;
  const MAX_ITEMS = 500;
  const MOODS = ["calm", "playful", "elegant", "tech", "warm", "natural"];
  const result: GalleryImportResult = {
    error: "", favorites: [], presets: Object.create(null), added: 0, skipped: 0, conflicts: [], invalid: 0, unknown: 0,
  };
  if (typeof text !== "string" || text.length > MAX_BYTES) { result.error = "size"; return result; }
  let data: any;
  try { data = JSON.parse(text); } catch { result.error = "parse"; return result; }
  if (!data || typeof data !== "object" || Array.isArray(data) || data.format !== "rive-mcp-gallery-settings" || data.version !== 1) {
    result.error = "format";
    return result;
  }
  const known = new Set(knownIds);
  const isForbiddenKey = (id: string) => id === "__proto__" || id === "constructor" || id === "prototype";
  const favorites = new Set<string>(existing.favorites);
  if (Array.isArray(data.favorites)) {
    for (const id of data.favorites.slice(0, MAX_ITEMS)) {
      if (typeof id !== "string" || isForbiddenKey(id)) { result.invalid++; continue; }
      if (!known.has(id)) { result.unknown++; continue; }
      favorites.add(id);
    }
  }
  const presets: Record<string, GalleryPreset> = Object.assign(Object.create(null), existing.presets);
  if (data.presets && typeof data.presets === "object" && !Array.isArray(data.presets)) {
    for (const [id, p] of Object.entries(data.presets).slice(0, MAX_ITEMS) as [string, any][]) {
      if (isForbiddenKey(id)) { result.invalid++; continue; }
      if (!known.has(id)) { result.unknown++; continue; }
      const valid = p && typeof p === "object" && p.template === id
        && typeof p.color === "string" && /^#[0-9a-f]{6}$/i.test(p.color)
        && (p.theme === "dark" || p.theme === "light")
        && (p.mood === undefined || MOODS.includes(p.mood))
        && Number.isFinite(p.speed) && p.speed >= 0.25 && p.speed <= 3
        && Number.isFinite(p.scale) && p.scale >= 0.5 && p.scale <= 2
        && Number.isInteger(p.width) && p.width >= 64 && p.width <= 2048
        && Number.isInteger(p.height) && p.height >= 64 && p.height <= 2048;
      if (!valid) { result.invalid++; continue; }
      if (presets[id]) { result.skipped++; result.conflicts.push(id); continue; }
      presets[id] = {
        template: id, color: p.color.toLowerCase(), theme: p.theme,
        ...(p.mood !== undefined ? { mood: p.mood } : {}),
        speed: p.speed, scale: p.scale, width: p.width, height: p.height,
      };
      result.added++;
    }
  }
  result.favorites = [...favorites];
  result.presets = presets;
  return result;
}
