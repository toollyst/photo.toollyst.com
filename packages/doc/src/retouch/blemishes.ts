import { type FaceBlemish, facesBlemishesAt, type Stroke } from '@photo/engine';

import { hasBlankBottom } from '../bottom';
import type { PhotoDocument, Step } from '../document';
import type { Edit } from '../edit';
import type { FlowProblem, PhotoPorts } from '../flows';
import { orderFaces } from '../photo/face';
import { healMarks, type Mark, markStroke, marksStep } from './marks';
import { retouchOn, strokesPlace } from './retouch-place';

/*
 * The marks on the skin of faces, healed together: pimples and sores each
 * by a stroke that takes its texture from a place near it, on one healing
 * layer of their own. Moles and freckles are found too and left, for a hand
 * to choose. Which of them are healed is what strokes the layer has, so
 * Undo says so as well.
 */

/** The name of the layer they are healed on, by which it is found again. */
export const BLEMISHES = 'Blemishes';

/** The layer blemishes are healed on. */
export const blemishStep = (photo: PhotoDocument): Step | undefined =>
  marksStep(photo, BLEMISHES);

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

/** The stroke that heals a mark, or a place pressed (0–1) as wide as `size` (a share of the shorter side). */
export const blemishStroke = (mark: Mark): Stroke =>
  markStroke(mark, OVER, SOFT);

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

/** Has these strokes alone on the layer blemishes are healed on (`healMarks`). */
export const healBlemishes = (
  photo: PhotoDocument,
  how: { strokes: readonly Stroke[]; after: string | null },
  others: string[],
): Edit<string | null> | null =>
  healMarks(
    photo,
    { ...how, name: BLEMISHES, label: 'Heal blemishes' },
    others,
  );
