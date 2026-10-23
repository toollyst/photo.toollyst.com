import { MAX_LUT_3D } from '@photo/engine';

/*
 * Files a tool's input made before its edit exists (a .cube file's text
 * read into a color table, RT-97): held here by asset id until the edit
 * that names them is handed to the window, which keeps them with it
 * (`Edit.assets`, `document/hand-over.ts`). Bounded by bytes, not count:
 * a call reads one table, so as much as the largest one a file may hold
 * (256³ floats, 201 MB) with its header; the newest is always held, and an
 * input read but never used is let go, oldest first, as newer ones come.
 */

/** The largest table's asset: its floats, and room for the header before them. */
const HELD_BYTES = MAX_LUT_3D ** 3 * 3 * 4 + 64;
const held = new Map<string, Blob>();
let heldBytes = 0;

function letGo(id: string) {
  const blob = held.get(id);
  if (!blob) return;
  held.delete(id);
  heldBytes -= blob.size;
}

/** Holds a file for the edit that will name it. */
export function holdAsset(id: string, blob: Blob) {
  letGo(id);
  held.set(id, blob);
  heldBytes += blob.size;
  while (heldBytes > HELD_BYTES && held.size > 1) {
    const oldest = held.keys().next().value;
    if (oldest === undefined) break;
    letGo(oldest);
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
    letGo(id);
  }
  return taken;
}
