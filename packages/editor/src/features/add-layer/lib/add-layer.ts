import { layerKindOf } from '@photo/engine';
import type { LayerChoice, LayerPreset } from '@photo/engine-tools';
import {
  BOARD_TOOL,
  groupSpan,
  insertionIndex,
  type Photo,
  selectedBoard,
  usePhotoStore,
} from '../../../entities/photo';

/** What goes on a layer rather than changing what is under it. */
const CONTENT = new Set([
  'text',
  'image',
  'shape',
  'fill',
  'gradient',
  'paint',
]);

/** `Layer 3` for a photo with two layers already. */
export const nextLayerName = (photo: Photo) =>
  `Layer ${Object.values(photo.groups).filter((group) => group.board).length + 1}`;

/**
 * Adds by hand, as in Photoshop: an empty layer, or something on the
 * selected layer (above the selected item, or on top of the layer). Text,
 * images, shapes and fills get a layer of their own when none is selected;
 * adjustments and effects then change everything under them. Returns the
 * new step's id.
 */
export function addLayer(
  photo: Photo,
  choice: Pick<LayerChoice, 'toolId' | 'values' | 'name'>,
): string | null {
  const store = usePhotoStore.getState();
  if (choice.toolId === BOARD_TOOL) {
    return store.addBoard(photo.id, nextLayerName(photo));
  }
  const board = selectedBoard(photo);
  if (board) {
    const span = groupSpan(photo, board.id);
    const { selection } = photo;
    const own =
      selection.kind !== 'step' ||
      photo.steps.find((step) => step.id === selection.stepId)?.toolId ===
        BOARD_TOOL;
    const at = own || !span ? (span?.end ?? -1) + 1 : insertionIndex(photo);
    return store.insertStep(
      photo.id,
      choice.toolId,
      at,
      choice.values,
      board.id,
    );
  }
  const kind = layerKindOf(choice.toolId);
  if (kind && CONTENT.has(kind)) {
    return store.addBoard(photo.id, choice.name, [
      { toolId: choice.toolId, values: choice.values },
    ]);
  }
  return store.insertStep(
    photo.id,
    choice.toolId,
    insertionIndex(photo),
    choice.values,
  );
}

/** A ready-made layer, everything on it set up, above the selection. */
export const addLayerPreset = (photo: Photo, preset: LayerPreset) =>
  usePhotoStore.getState().addBoard(photo.id, preset.name, preset.items);
