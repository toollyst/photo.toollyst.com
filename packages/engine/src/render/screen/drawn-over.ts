import type { Stroke } from '../../core/types';
import { chainsOf } from '../pipeline';
import type { StepJob } from '../protocol';
import type { PhotoState } from '../state';
import { asRun } from './look';

/*
 * Worker only. How much of what is retouched is drawn already: a photo of
 * hundreds of strokes has the picture after them, and the next one is
 * looked for on that, not on all of them painted again.
 */

/** Strokes the last run hasn't drawn yet, at most, that are looked past. */
const LATE = 4;

const strokesOf = (job: StepJob | undefined): readonly Stroke[] | null => {
  const strokes = job?.layers[0]?.props.strokes;
  return Array.isArray(strokes) ? strokes : null;
};

const withStrokes = (job: StepJob, count: number): StepJob => {
  const [first, ...rest] = job.layers;
  const strokes = strokesOf(job)?.slice(0, count);
  return {
    ...job,
    layers: [{ ...first, props: { ...first.props, strokes } }, ...rest],
  };
};

/** The picture after some of the strokes of a step, and all under it. */
export type DrawnOver = {
  bitmap: ImageBitmap;
  /** Which of the steps over `under` it is after. */
  step: number;
  /** How many of that one's strokes it has. */
  strokes: number;
};

/** The most of `over`, the steps retouched over `under`, whose picture the photo has at its full size; null when it has none. */
export function drawnOver(
  photo: PhotoState,
  under: readonly StepJob[],
  over: readonly StepJob[],
): DrawnOver | null {
  for (let step = over.length - 1; step >= 0; step--) {
    const job = over[step];
    const entry = photo.steps.get(job.id);
    const all = strokesOf(job)?.length;
    if (!entry?.bitmap || all === undefined) continue;
    const ran = strokesOf(photo.jobs.find(({ id }) => id === job.id));
    const counts = new Set<number>();
    for (const most of [all, ran?.length ?? 0]) {
      for (let late = 0; late <= LATE; late++) {
        if (most - late > 0 && most - late <= all) counts.add(most - late);
      }
    }
    for (const strokes of counts) {
      const jobs = [
        ...under,
        ...over.slice(0, step),
        withStrokes(job, strokes),
      ];
      const chain = chainsOf(asRun(photo, jobs)).at(-1);
      if (entry.chain === chain) return { bitmap: entry.bitmap, step, strokes };
    }
  }
  return null;
}
