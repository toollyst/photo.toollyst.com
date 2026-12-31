import type { Artboard, Size } from '@photo/engine';
import type { PhotoDocument } from '../document';
import type { Edit } from '../edit';
import { turnedBounds, unionOf } from '../layers/transform';
import { inGroup } from '../read';
import {
  artboardsOf,
  type CanvasSize,
  canvasSize,
  editArtboard,
  resizeCanvas,
} from './artboards';
import { placedItems } from './layout';

/*
 * The canvas and its pages fitted to what is on them: Photoshop's Image ›
 * Reveal All (the canvas grows to hold every layer that reaches past it)
 * and Illustrator's Artboards › Fit to Artwork Bounds and Fit to Selected
 * Art (a page round what is drawn on it). Both read where the visible
 * layers draw (`placedItems`), in pixels of the canvas: the one the
 * document says they draw on (`canvasSize`), not the picture as last
 * drawn, which lags an edit that just changed the canvas (a page added).
 */

export type Bounds = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

/** Where the visible layers (or only `ids`) draw, in pixels of `frame`; null for none. */
export function drawnBounds(
  photo: PhotoDocument,
  frame: Size,
  ids?: readonly string[],
): Bounds | null {
  const rects = placedItems(photo, frame)
    .filter(
      ({ step }) =>
        !ids ||
        ids.includes(step.id) ||
        // What is on it, on a layer in it too.
        ids.some((id) => inGroup(photo, step, id)),
    )
    .map(({ box }) => turnedBounds(box, frame));
  const union = unionOf(rects);
  if (!union) return null;
  // Whole pixels; a box's 0–1 values are kept to a few places, so a
  // hundredth of a pixel over is not one more.
  const out = (value: number) => Math.floor(value + 0.05);
  const up = (value: number) => Math.ceil(value - 0.05);
  return {
    left: out(union.x * frame.width),
    top: out(union.y * frame.height),
    right: up((union.x + union.width) * frame.width),
    bottom: up((union.y + union.height) * frame.height),
  };
}

/**
 * Photoshop's Reveal All: the canvas grown on each side by as much as a
 * layer reaches past it, the new space `color` (transparent when none);
 * the layers keep their pixels. One edit; the result is the canvas's new
 * size (with `asked` when every layer needs more than a canvas holds yet).
 * Null when everything is on the canvas already.
 */
export function revealAll(
  photo: PhotoDocument,
  drawnFrame: Size,
  color = 'transparent',
): Edit<CanvasSize> | null {
  const frame = canvasSize(photo, drawnFrame);
  const drawn = drawnBounds(photo, frame);
  if (!drawn) return null;
  const left = Math.max(0, -drawn.left);
  const top = Math.max(0, -drawn.top);
  const right = Math.max(0, drawn.right - frame.width);
  const bottom = Math.max(0, drawn.bottom - frame.height);
  if (!left && !top && !right && !bottom) return null;
  let now = photo;
  let size = frame;
  let last: Edit<Size> | null = null;
  // Out to the left and top, then to the right and bottom.
  for (const [grow, anchor] of [
    [{ width: left, height: top }, 'bottom-right'],
    [{ width: right, height: bottom }, 'top-left'],
  ] as const) {
    if (!grow.width && !grow.height) continue;
    const made = resizeCanvas(now, size, {
      width: size.width + grow.width,
      height: size.height + grow.height,
      anchor,
      color,
    });
    if (!made) continue;
    now = {
      ...now,
      steps: made.steps,
      ...(made.area ? { area: made.area } : {}),
      ...(made.layout ? { layout: made.layout } : {}),
    };
    size = made.result;
    last = made;
  }
  if (!last) return null;
  // Every layer would need this much; past a canvas's largest, say so.
  const asked = {
    width: Math.round(frame.width + left + right),
    height: Math.round(frame.height + top + bottom),
  };
  const short = size.width < asked.width || size.height < asked.height;
  return {
    label: 'Reveal all',
    steps: now.steps,
    selection: photo.selection,
    ...(now.area !== photo.area && now.area ? { area: now.area } : {}),
    ...(now.layout !== photo.layout && now.layout
      ? { layout: now.layout }
      : {}),
    result: short ? { width: size.width, height: size.height, asked } : size,
  };
}

/**
 * Illustrator's Fit to Artwork Bounds (and, given `ids`, Fit to Selected
 * Art): a page round what is drawn on it, kept on the canvas. `which` is
 * its number or name. The art on it is what is drawn mostly inside it;
 * none there, all the art. Null when there is no such page, no art, or
 * it fits already.
 */
export function fitArtboard(
  photo: PhotoDocument,
  drawnFrame: Size,
  which: string | number,
  ids?: readonly string[],
): Edit<Artboard> | null {
  const frame = canvasSize(photo, drawnFrame);
  const boards = artboardsOf(photo)?.boards ?? [];
  const board =
    typeof which === 'number'
      ? boards[which]
      : boards.find((each) => each.name === which);
  if (!board) return null;
  let drawn = drawnBounds(photo, frame, ids);
  if (!ids) {
    const onIt = placedItems(photo, frame)
      .filter(({ box }) => {
        const cx = (box.x + box.width / 2) * frame.width;
        const cy = (box.y + box.height / 2) * frame.height;
        return (
          cx >= board.x &&
          cx <= board.x + board.width &&
          cy >= board.y &&
          cy <= board.y + board.height
        );
      })
      .map(({ step }) => step.id);
    if (onIt.length) drawn = drawnBounds(photo, frame, onIt);
  }
  if (!drawn) return null;
  const x = Math.max(0, drawn.left);
  const y = Math.max(0, drawn.top);
  const width = Math.min(frame.width, drawn.right) - x;
  const height = Math.min(frame.height, drawn.bottom) - y;
  if (width < 1 || height < 1) return null;
  if (
    x === board.x &&
    y === board.y &&
    width === board.width &&
    height === board.height
  ) {
    return null;
  }
  const made = editArtboard(photo, boards.indexOf(board), {
    x,
    y,
    width,
    height,
  });
  return made && { ...made, label: 'Fit artboard' };
}
