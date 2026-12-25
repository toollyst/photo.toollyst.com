import type { Size } from '@photo/engine';

import type { StageArea } from './view';

/** Between two pictures side by side, in px. */
const GAP = 16;

/** Room for one of two pictures: what it is fitted into, and what of the stage is its own. */
export type Pane = { area: StageArea; pane: StageArea };

const fitted = (area: StageArea, { width, height }: Size) =>
  Math.min(area.width / width, area.height / height);

/** A stage's room and the stage itself cut in two, across or down, the gap between them. */
function halves(
  inner: StageArea,
  stage: Size,
  across: boolean,
): { before: Pane; now: Pane } {
  const [start, size] = across
    ? ([inner.left, inner.width] as const)
    : ([inner.top, inner.height] as const);
  const half = Math.max(0, (size - GAP) / 2);
  const from = start + half + GAP;
  const cut = (at: number, room: number, box: StageArea): StageArea =>
    across
      ? { ...box, left: at, width: room }
      : { ...box, top: at, height: room };
  const whole = { left: 0, top: 0, ...stage };
  const end = across ? stage.width : stage.height;
  return {
    before: {
      area: cut(start, half, inner),
      pane: cut(0, start + half, whole),
    },
    now: { area: cut(from, half, inner), pane: cut(from, end - from, whole) },
  };
}

/**
 * Where two pictures as large as each other stand, as it was before the
 * one as it is now: one beside the other or over it, whichever shows them
 * larger.
 */
export function besidePanes(inner: StageArea, stage: Size, image: Size) {
  const across = halves(inner, stage, true);
  const down = halves(inner, stage, false);
  return fitted(across.now.area, image) >= fitted(down.now.area, image)
    ? across
    : down;
}
