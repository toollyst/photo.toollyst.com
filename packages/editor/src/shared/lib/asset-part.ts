/**
 * Which part of a person's file an asset's pixels are, so a work can read
 * them from the file again instead of keeping a copy (AGENTS.md: a copy is
 * only an action the person chooses):
 * - `whole`: the file itself (a picture put on the photo).
 * - `psd`: a layer's pixels in a Photoshop file, by `psdPixels`' key, or
 *   its `n`th alpha channel (`channel:n`).
 * - `svg`: the `index`th distinct picture inside an SVG file.
 * - `project`: an asset inside a project file (.toollyst), by its id.
 * - `raw`: a camera RAW file's linear pixels (Camera RAW's data).
 */
export type AssetPart =
  | { kind: 'whole' }
  | { kind: 'psd'; key: string }
  | { kind: 'svg'; index: number }
  | { kind: 'project'; id: string }
  | { kind: 'raw' };

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** An asset part as kept, or null when it is not one. */
export function readAssetPart(value: unknown): AssetPart | null {
  if (!isObject(value)) return null;
  switch (value.kind) {
    case 'whole':
      return { kind: 'whole' };
    case 'raw':
      return { kind: 'raw' };
    case 'psd':
      return typeof value.key === 'string' && value.key
        ? { kind: 'psd', key: value.key }
        : null;
    case 'svg':
      return Number.isInteger(value.index) && (value.index as number) >= 0
        ? { kind: 'svg', index: value.index as number }
        : null;
    case 'project':
      return typeof value.id === 'string' && value.id
        ? { kind: 'project', id: value.id }
        : null;
    default:
      return null;
  }
}
