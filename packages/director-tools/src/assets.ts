/*
 * Files a tool's input made before its edit exists (a .cube file's text
 * read into a color table, RT-97): held here by asset id until the edit
 * that names them is handed to the window, which keeps them with it
 * (`Edit.assets`, `document/hand-over.ts`). A few at most: an input read
 * but never used is let go as newer ones come.
 */

const HELD = 8;
const held = new Map<string, Blob>();

/** Holds a file for the edit that will name it. */
export function holdAsset(id: string, blob: Blob) {
  held.delete(id);
  held.set(id, blob);
  while (held.size > HELD) {
    const oldest = held.keys().next().value;
    if (oldest === undefined) break;
    held.delete(oldest);
  }
}

/** The file held for `id`, if any. */
export function heldAsset(id: string): Blob | undefined {
  return held.get(id);
}

/** The held files among `ids`, by id, no longer held. */
export function takeHeldAssets(ids: readonly string[]): Record<string, Blob> {
  const taken: Record<string, Blob> = {};
  for (const id of ids) {
    const blob = held.get(id);
    if (!blob) continue;
    taken[id] = blob;
    held.delete(id);
  }
  return taken;
}
