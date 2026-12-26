import type { PatchMode } from '@photo/doc';
import { takeTool } from '@photo/editor';
import { create } from 'zustand';

/*
 * What the patch tool does with what it is on: covers it with the picture
 * from elsewhere, or takes it somewhere else, moved or copied. For this
 * visit. Pressed by the selection, the tool is on what is selected.
 */

/** The patch tool, by its id. */
export const PATCH_TOOL = 'patch';

type Moving = {
  mode: PatchMode;
  /** The photo whose selection it was just taken for, not the layer picked in the list. */
  selected: string | null;
};

export const useMoving = create<Moving>(() => ({
  mode: 'patch',
  selected: null,
}));

/** Takes the tool to move what is selected. */
export function moveSelected(photoId: string) {
  useMoving.setState({ mode: 'move', selected: photoId });
  takeTool(photoId, PATCH_TOOL);
}
