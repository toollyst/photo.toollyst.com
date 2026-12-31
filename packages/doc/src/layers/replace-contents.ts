import { FULL_RECT, type Placement, type Size } from '@photo/engine';
import type { PhotoDocument } from '../document';
import type { Edit } from '../edit';
import { BOARD_TOOL, inGroup, isStepLocked } from '../read';
import { BITMAP_TOOL, bitmapStep } from '../retouch/bake';

/*
 * Photoshop's Layer › Smart Objects › Replace Contents (and Relink to
 * File): what a smart object holds becomes a picture, its transform, mask,
 * style and how it mixes kept. A layer moved as one picture (a board, its
 * `placement` and `source`) has everything on it replaced by the picture
 * as Pixels fitted into its smart object area; a Pixels layer (or a layer
 * holding only that) draws the new picture in its box instead, fitted
 * within it, turned, flipped and bent as it was.
 */

type Rect = { x: number; y: number; width: number; height: number };

/** `picture` fitted within `rect` (0–1 of `frame`), its own shape kept, in the middle. */
function fittedIn(rect: Rect, picture: Size, frame: Size): Rect {
  const width = rect.width * frame.width;
  const height = rect.height * frame.height;
  const scale = Math.min(width / picture.width, height / picture.height);
  const w = (picture.width * scale) / frame.width;
  const h = (picture.height * scale) / frame.height;
  return {
    x: rect.x + (rect.width - w) / 2,
    y: rect.y + (rect.height - h) / 2,
    width: w,
    height: h,
  };
}

/**
 * Replace Contents of `id`, a layer (group id) or a Pixels step, with the
 * picture `assetId` of size `picture`. One undo; the result is the Pixels
 * step drawing it. Null when it is neither, is locked, or the picture has
 * no size.
 */
export function replaceContents(
  photo: PhotoDocument,
  id: string,
  { assetId, picture }: { assetId: string; picture: Size },
  frame: Size,
): Edit<string> | null {
  if (!(picture.width > 0 && picture.height > 0)) return null;
  // A layer holding only Pixels (a placed picture) has them replaced.
  const held = photo.steps.filter(
    (step) => step.toolId !== BOARD_TOOL && inGroup(photo, step, id),
  );
  const only = held.length === 1 ? held[0].id : id;
  const pixels = photo.steps.find(
    (step) => step.id === only && step.toolId === BITMAP_TOOL,
  );
  if (pixels) {
    if (isStepLocked(photo, pixels)) return null;
    const box = pixels.values.placement as Placement;
    const steps = photo.steps.map((step) =>
      step === pixels
        ? {
            ...step,
            values: {
              ...step.values,
              asset: assetId,
              placement: { ...box, ...fittedIn(box, picture, frame) },
            },
          }
        : step,
    );
    return {
      label: 'Replace contents',
      steps,
      selection: photo.selection,
      result: pixels.id,
    };
  }
  const board = photo.steps.find(
    (step) => step.toolId === BOARD_TOOL && step.groupId === id,
  );
  if (!board || isStepLocked(photo, board)) return null;
  const area = (board.values.source as Rect | undefined) ?? FULL_RECT;
  const drawn = bitmapStep(
    {
      assetId,
      placement: { ...fittedIn(area, picture, frame), rotation: 0 },
    },
    id,
  );
  if (!drawn) return null;
  // What was on it, and the layers inside it, go; the picture is all it holds.
  const steps = photo.steps.flatMap((step) =>
    step === board ? [step, drawn] : inGroup(photo, step, id) ? [] : [step],
  );
  return {
    label: 'Replace contents',
    steps,
    selection: { kind: 'group', groupId: id },
    result: drawn.id,
  };
}
