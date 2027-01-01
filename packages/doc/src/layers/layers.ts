import {
  type FormValues,
  layerIs,
  layerKindOf,
  type Size,
} from '@photo/engine';
import type { PhotoDocument } from '../document';
import type { Edit } from '../edit';
import { addBoard, insertStep } from '../edits';
import { BOARD_TOOL, groupSpan, insertionIndex, selectedBoard } from '../read';
import { BITMAP_TOOL } from '../retouch/bake';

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
    return addBoard(photo, {
      name: nextLayerName(photo),
      values: choice.values,
      others,
    });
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
  // Content (its spec says so) goes on a layer of its own.
  if (kind && layerIs(kind, 'content')) {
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

/** How much of the frame a placed picture takes at most, on either side. */
const PICTURE_SHARE = 0.6;

/**
 * A picture (an asset, e.g. a file the person picked or pasted) put on the
 * photo on a layer of its own, as Pixels: in the middle, with its own shape,
 * at its own size or smaller, never more than 60% of the frame on a side
 * (`whole`: pixel for pixel, whatever it covers).
 * The result is the Pixels step's id.
 */
export function placePicture(
  photo: PhotoDocument,
  {
    assetId,
    picture,
    frame,
    name,
    whole = false,
  }: {
    assetId: string;
    picture: Size;
    frame: Size;
    name: string;
    whole?: boolean;
  },
  others: string[],
): Edit<string> | null {
  if (!picture.width || !picture.height || !frame.width || !frame.height) {
    return null;
  }
  const scale = whole
    ? 1
    : Math.min(
        1,
        (PICTURE_SHARE * frame.width) / picture.width,
        (PICTURE_SHARE * frame.height) / picture.height,
      );
  const width = (picture.width * scale) / frame.width;
  const height = (picture.height * scale) / frame.height;
  return addBoard(photo, {
    name,
    contents: [
      {
        toolId: BITMAP_TOOL,
        values: {
          asset: assetId,
          placement: {
            x: (1 - width) / 2,
            y: (1 - height) / 2,
            width,
            height,
            rotation: 0,
          },
        },
      },
    ],
    others,
  });
}
