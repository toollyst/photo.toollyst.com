import { layerKindOf, type Size, type Stroke } from '@photo/engine';

import type { PhotoDocument, Step } from '../document';
import type { Edit } from '../edit';
import { removeStep } from '../edits';
import { isStepLocked, isStepOn } from '../read';
import { editTo, laidAt, strokesOf } from './retouch-paint';

/*
 * Marks found on a photo (a face's blemishes, the sensor's dust) healed
 * together: each by a stroke that takes its texture from a place near it,
 * on one healing layer of their own, found again by its name. Which of them
 * are healed is what strokes the layer has, so Undo says so as well.
 */

const HEAL_TOOL = 'layer:heal';

/** A mark: its place (0–1) and its width, of the shorter side. */
export type Mark = { x: number; y: number; size: number };

/** The layer of a name marks are healed on. */
export const marksStep = (
  photo: PhotoDocument,
  name: string,
): Step | undefined =>
  photo.steps.findLast(
    (step) =>
      layerKindOf(step.toolId) === 'heal' &&
      step.name === name &&
      !step.groupId &&
      isStepOn(photo, step) &&
      !isStepLocked(photo, step),
  );

const round5 = (n: number) => Math.round(n * 1e5) / 1e5;

/** The stroke that heals a mark, `over` times as wide as it, its edge `soft` (%). */
export const markStroke = (
  { x, y, size }: Mark,
  over: number,
  soft: number,
): Stroke => ({
  erase: false,
  size: Math.max(0.05, Math.round(size * over * 1e4) / 100),
  soft,
  points: [round5(x), round5(y)],
});

/** Which of a layer's strokes heals a mark; -1 when none does. */
export function healedBy(
  strokes: readonly Stroke[],
  { x, y, size }: Mark,
  { width, height }: Size,
): number {
  const near = (size * Math.min(width, height)) / 2;
  return strokes.findIndex(
    ({ points }) =>
      points.length === 2 &&
      Math.hypot((points[0] - x) * width, (points[1] - y) * height) <= near,
  );
}

/**
 * Has these strokes alone on the layer of this name, laid right
 * after step `after` when there is none yet; without strokes it goes. The
 * result is the layer's id.
 */
export function healMarks(
  photo: PhotoDocument,
  {
    strokes,
    after,
    name,
    label,
  }: {
    strokes: readonly Stroke[];
    after: string | null;
    name: string;
    label: string;
  },
  others: string[],
): Edit<string | null> | null {
  const step = marksStep(photo, name);
  if (!step) {
    if (!strokes.length) return null;
    const end = photo.steps.findIndex(({ id }) => id === after);
    if (after && end < 0) return null;
    const made = laidAt(
      photo,
      { index: end + 1 },
      { toolId: HEAL_TOOL, values: { strokes: [...strokes] } },
      others,
    );
    if (!made) return null;
    const steps = made.photo.steps.map((each) =>
      each.id === made.id ? { ...each, name } : each,
    );
    return editTo(photo, { ...made.photo, steps }, { label, result: made.id });
  }
  if (!strokes.length) {
    const gone = removeStep(photo, photo.steps.indexOf(step));
    return gone && { ...gone, label, result: null };
  }
  const before = strokesOf(step);
  if (
    before.length === strokes.length &&
    before.every((each, i) => each === strokes[i])
  ) {
    return null;
  }
  const values = { ...step.values, strokes: [...strokes] };
  return editTo(
    photo,
    {
      ...photo,
      steps: photo.steps.map((each) =>
        each === step ? { ...step, values } : each,
      ),
    },
    { label, result: step.id },
  );
}
