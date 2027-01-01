import { type DustSpeck, dustAt, type Stroke } from '@photo/engine';

import type { PhotoDocument, Step } from '../document';
import type { Edit } from '../edit';
import type { Flow, PhotoPorts } from '../flows';
import { foundBy } from '../history/again';
import { healMarks, type Mark, markStroke, marksStep } from './marks';
import { retouchOn, strokesPlace } from './retouch-place';

/*
 * Dust on the sensor, found and healed together (Lightroom's Distraction
 * Removal › Dust) on one healing layer of its own. Put on another photo it
 * is looked for there again: the sensor had it in the same place, but it
 * shows only where that photo is even.
 */

/** The name of the layer it is healed on, by which it is found again. */
export const DUST = 'Dust';

/** The layer dust is healed on. */
export const dustStep = (photo: PhotoDocument): Step | undefined =>
  marksStep(photo, DUST);

/** What was found, and the step (null: the photo as opened) it was found over: it is healed right after it. */
export type DustFound = { marks: DustSpeck[]; after: string | null };

export type DustPorts = Pick<PhotoPorts, 'pixels' | 'dust'>;

/** The long side the photo is looked at: a speck of a few pixels in 40 megapixels still shows. */
const SIDE = 3072;

/** Looks for dust, however faint, under what healed it before. */
export async function findDustFlow(
  photo: PhotoDocument,
  ports: DustPorts,
): Promise<DustFound> {
  const step = dustStep(photo);
  const index = step
    ? photo.steps.indexOf(step)
    : strokesPlace(photo, retouchOn(photo, { aim: 'photo', blank: false }))
        .index;
  const under = photo.steps.slice(0, index);
  const picture = await ports.pixels(
    { steps: under, groups: photo.groups },
    SIDE,
  );
  return {
    marks: await ports.dust(picture),
    after: under.at(-1)?.id ?? null,
  };
}

/** How much wider than a speck the stroke that heals it is. */
const OVER = 1.7;
const SOFT = 40;

/** The stroke that heals a speck, or a place pressed as wide as `size`. */
export const dustStroke = (mark: Mark): Stroke => markStroke(mark, OVER, SOFT);

/** How faint dust is found, unless said. */
export const DUST_SENSITIVITY = 50;

/** Has these strokes alone on the layer dust is healed on (`healMarks`). */
export const healDust = (
  photo: PhotoDocument,
  how: { strokes: readonly Stroke[]; after: string | null },
  others: string[],
): Edit<string | null> | null =>
  healMarks(photo, { ...how, name: DUST, label: 'Heal dust' }, others);

/** Dust looked for and healed at once, whatever was healed of it before: the layer's id and how many are. */
export async function dustFlow(
  photo: PhotoDocument,
  ports: DustPorts,
  sensitivity = DUST_SENSITIVITY,
): Promise<Flow<{ stepId: string | null; healed: number }>> {
  const { marks, after } = await findDustFlow(photo, ports);
  const seen = dustAt(marks, sensitivity);
  if (!seen.length && !dustStep(photo)) return { problem: 'nothing' };
  return {
    make: (now, others) => {
      const edit = healDust(
        now,
        { strokes: seen.map(dustStroke), after },
        others,
      );
      return foundBy(
        edit && {
          ...edit,
          result: { stepId: edit.result, healed: seen.length },
        },
        { find: 'dust', sensitivity },
      );
    },
    assets: [],
  };
}
