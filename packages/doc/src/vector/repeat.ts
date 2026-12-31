import type { RepeatMode, Size } from '@photo/engine';
import type { PhotoDocument } from '../document';
import type { Edit } from '../edit';
import { artworkBox } from '../layers/copies';
import { addLayer } from '../layers/layers';
import { boardOf, groupSteps } from '../read';

export const REPEAT_TOOL = 'layer:repeat';

const boardFor = (photo: PhotoDocument, id: string) =>
  photo.groups[id]?.board
    ? photo.groups[id]
    : boardOf(
        photo,
        photo.steps.find((step) => step.id === id),
      );

/** The repeat on the layer `id`, or on the one the step `id` is on. */
export const repeatOn = (photo: PhotoDocument, id: string) => {
  const board = boardFor(photo, id);
  return board
    ? groupSteps(photo, board.id).find(({ toolId }) => toolId === REPEAT_TOOL)
    : undefined;
};

const percent = (n: number) => Math.round(n * 1000) / 10;

/**
 * Where a repeat first turns, or mirrors: a circle's middle below what is
 * on the layer, a mirror's line just past its right edge, so the copies
 * show beside it at once.
 */
function middleFor(
  photo: PhotoDocument,
  groupId: string,
  mode: RepeatMode,
  frame: Size,
) {
  const box = artworkBox(photo, groupId, frame);
  if (!box || mode === 'grid') return {};
  const mirrored = mode === 'mirror';
  const across = box.x + box.width * (mirrored ? 1.1 : 0.5);
  const down = box.y + box.height * (mirrored ? 0.5 : 1.9);
  return { x: percent(across / frame.width), y: percent(down / frame.height) };
}

/**
 * Illustrator's Repeat put on the layer `id` (or the one the step is on),
 * around a circle, in a grid or mirrored; the one it has already goes that
 * way instead. `frame` is the picture the layers draw on, in pixels. One
 * undo; the repeat's step id. Null when there is no such layer, or it
 * repeats that way already.
 */
export function repeatLayer(
  photo: PhotoDocument,
  id: string,
  mode: RepeatMode,
  frame: Size,
): Edit<string> | null {
  const board = boardFor(photo, id);
  if (!board) return null;
  const values = { mode, ...middleFor(photo, board.id, mode, frame) };
  const now = repeatOn(photo, id);
  if (now) {
    if ((now.values.mode ?? 'radial') === mode) return null;
    return {
      label: 'Repeat',
      steps: photo.steps.map((step) =>
        step.id === now.id
          ? { ...step, values: { ...step.values, ...values } }
          : step,
      ),
      selection: { kind: 'step', stepId: now.id },
      result: now.id,
    };
  }
  const edit = addLayer(
    { ...photo, selection: { kind: 'group', groupId: board.id } },
    { toolId: REPEAT_TOOL, values, name: 'Repeat' },
    [],
  );
  return edit && { ...edit, label: 'Repeat' };
}
