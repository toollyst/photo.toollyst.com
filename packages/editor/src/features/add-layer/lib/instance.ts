import {
  applySymbolism,
  addInstance as instanceOf,
  type SprayInput,
  type SymbolismInput,
  sprayLayerSymbols,
} from '@photo/doc';
import type { Placement, SymbolismTool } from '@photo/engine';

import { layerFrame, usePhotoStore } from '../../../entities/photo';

/**
 * A new layer on top drawing the layer `of` again (a symbol instance, a
 * linked smart object): change the original and it changes. `placement`
 * moves it from where the original is. Its step id, or null.
 */
export function addInstance(
  photoId: string,
  of: string,
  placement?: Placement,
): string | null {
  return (
    usePhotoStore
      .getState()
      .edit(photoId, (photo) => instanceOf(photo, of, placement)) ?? null
  );
}

/**
 * The Symbol Sprayer: copies of `input.of` laid along a stroke, into the
 * set `setId` or a new one on top. One undo; the set's step id, or null.
 */
export function spraySymbols(
  photoId: string,
  input: SprayInput,
  setId?: string,
): string | null {
  return (
    usePhotoStore
      .getState()
      .edit(photoId, (photo, others) =>
        sprayLayerSymbols(photo, input, others, layerFrame(photo), setId),
      ) ?? null
  );
}

/**
 * A symbolism tool's stroke over the set `setId` (shift, scrunch, size,
 * spin, stain, screen, remove). One undo; false when nothing changed.
 */
export function symbolismStroke(
  photoId: string,
  setId: string,
  tool: SymbolismTool,
  input: SymbolismInput,
): boolean {
  let changed = false;
  usePhotoStore.getState().edit(photoId, (photo) => {
    const edit = applySymbolism(photo, setId, tool, input, layerFrame(photo));
    changed = !!edit;
    return edit;
  });
  return changed;
}
