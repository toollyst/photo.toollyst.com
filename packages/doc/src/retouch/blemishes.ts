import {
  type FaceBlemish,
  facesBlemishesAt,
  layerKindOf,
  type Size,
  type Stroke,
} from '@photo/engine';

import { hasBlankBottom } from '../bottom';
import type { PhotoDocument, Step } from '../document';
import type { Edit } from '../edit';
import { removeStep } from '../edits';
import type { FlowProblem, PhotoPorts } from '../flows';
import { orderFaces } from '../photo/face';
import { isStepLocked, isStepOn } from '../read';
import { editTo, laidAt, strokesOf } from './retouch-paint';
import { retouchOn, strokesPlace } from './retouch-place';

/*
 * The marks on the skin of faces, healed together: pimples and sores each
 * by a stroke that takes its texture from a place near it, on one healing
 * layer of their own. Moles and freckles are found too and left, for a hand
 * to choose. Which of them are healed is what strokes the layer has, so
 * Undo says so as well.
 */

const HEAL_TOOL = 'layer:heal';
/** The name of the layer they are healed on, by which it is found again. */
export const BLEMISHES = 'Blemishes';

/** The layer blemishes are healed on. */
export const blemishStep = (photo: PhotoDocument): Step | undefined =>
  photo.steps.findLast(
    (step) =>
      layerKindOf(step.toolId) === 'heal' &&
      step.name === BLEMISHES &&
      !step.groupId &&
      isStepOn(photo, step) &&
      !isStepLocked(photo, step),
  );

export type BlemishPorts = Pick<
  PhotoPorts,
  'around' | 'blemishes' | 'faces' | 'frame'
> &
  Parameters<typeof hasBlankBottom>[1];

/** What was found, and the step (null: the photo as opened) it was found over: they are healed right after it. */
export type BlemishesFound = { marks: FaceBlemish[]; after: string | null };

/** How much more than the face itself is read round it. */
const ROOM = 1.2;

/** Looks for the marks on the skin of every face of the photo, however faint, under what healed them before. */
export async function findBlemishesFlow(
  photo: PhotoDocument,
  ports: BlemishPorts,
): Promise<BlemishesFound | FlowProblem> {
  const step = blemishStep(photo);
  const blank = !step && (await hasBlankBottom(photo, ports));
  const index = step
    ? photo.steps.indexOf(step)
    : strokesPlace(photo, retouchOn(photo, { aim: 'photo', blank })).index;
  const after = photo.steps[index - 1]?.id ?? null;
  const faces = orderFaces(await ports.faces());
  if (!faces.length) return { problem: 'no-face', count: 0 };
  const { width, height } = ports.frame;
  const parts = await ports.around(
    faces.map(({ box }) => ({
      x: box.x + box.width / 2,
      y: box.y + box.height / 2,
      share:
        (ROOM * Math.max(box.width * width, box.height * height)) /
        Math.min(width, height),
    })),
    after,
  );
  const marks = await ports.blemishes(
    parts.map((part, i) => ({ ...part, points: faces[i].points })),
  );
  return { marks, after };
}

/** How much wider than a mark the stroke that heals it is. */
const OVER = 1.5;
const SOFT = 30;

const round5 = (n: number) => Math.round(n * 1e5) / 1e5;

/** The stroke that heals a mark, or a place pressed (0–1) as wide as `size` (a share of the shorter side). */
export const blemishStroke = ({
  x,
  y,
  size,
}: Pick<FaceBlemish, 'x' | 'y' | 'size'>): Stroke => ({
  erase: false,
  size: Math.max(0.05, Math.round(size * OVER * 1e4) / 100),
  soft: SOFT,
  points: [round5(x), round5(y)],
});

/** The marks healed and those left as they are, at a sensitivity 0–100: moles and freckles only when they are asked for (`own`). */
export function sortBlemishes(
  marks: readonly FaceBlemish[],
  { sensitivity, own }: { sensitivity: number; own: boolean },
): { healed: FaceBlemish[]; left: FaceBlemish[] } {
  const seen = facesBlemishesAt(marks, sensitivity);
  return {
    healed: seen.filter(({ kind }) => own || kind === 'sore'),
    left: seen.filter(({ kind }) => !own && kind !== 'sore'),
  };
}

/** How faint a blemish is found, unless said. */
export const BLEMISH_SENSITIVITY = 65;

/** Which of a layer's strokes heals a mark; -1 when none does. */
export function healedBy(
  strokes: readonly Stroke[],
  { x, y, size }: Pick<FaceBlemish, 'x' | 'y' | 'size'>,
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
 * Has these strokes alone on the layer blemishes are healed on, laid right
 * after step `after` when there is none yet; without strokes it goes. The
 * result is the layer's id.
 */
export function healBlemishes(
  photo: PhotoDocument,
  { strokes, after }: { strokes: readonly Stroke[]; after: string | null },
  others: string[],
): Edit<string | null> | null {
  const label = 'Heal blemishes';
  const step = blemishStep(photo);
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
      each.id === made.id ? { ...each, name: BLEMISHES } : each,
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
