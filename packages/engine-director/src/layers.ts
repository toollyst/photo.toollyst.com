import { type FormValues, layerKindOf } from '@photo/engine';

import type { PhotoDocument } from './document';
import type { Edit } from './edit';
import { addBoard, insertStep } from './edits';
import { BOARD_TOOL, groupSpan, insertionIndex, selectedBoard } from './read';

/** What goes on a layer rather than changing what is under it. */
const CONTENT = new Set([
  'text',
  'image',
  'shape',
  'path',
  'fill',
  'gradient',
  'paint',
]);

/** `Layer 3` for a photo with two layers already. */
export const nextLayerName = (photo: Pick<PhotoDocument, 'groups'>) =>
  `Layer ${Object.values(photo.groups).filter((group) => group.board).length + 1}`;

/**
 * Adds by hand, as in Photoshop: an empty layer, or something on the
 * selected layer (above the selected item, or on top of the layer). Text,
 * images, shapes and fills get a layer of their own when none is selected;
 * adjustments and effects then change everything under them. The result is
 * the new step's id.
 */
export function addLayer(
  photo: PhotoDocument,
  choice: { toolId: string; values?: FormValues; name: string },
  others: string[],
): Edit<string> | null {
  if (choice.toolId === BOARD_TOOL) {
    return addBoard(photo, { name: nextLayerName(photo), others });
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
    return insertStep(photo, {
      toolId: choice.toolId,
      index: at,
      values: choice.values,
      into: board.id,
      others,
    });
  }
  const kind = layerKindOf(choice.toolId);
  if (kind && CONTENT.has(kind)) {
    return addBoard(photo, {
      name: choice.name,
      contents: [{ toolId: choice.toolId, values: choice.values }],
      others,
    });
  }
  return insertStep(photo, {
    toolId: choice.toolId,
    index: insertionIndex(photo),
    values: choice.values,
    others,
  });
}
