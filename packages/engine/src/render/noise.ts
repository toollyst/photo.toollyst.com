import { hashString, stableStringify } from '../core/hash';
import { lessNoise, type PhotoNoise } from '../selection/edging/noise';
import { reading } from './cache';
import { noiseIn } from './mask/area-edge';
import { chainsOf } from './pipeline';
import type { NoiseJob, SampledJob, StepJob } from './protocol';
import { pictureOf } from './screen/look';
import type { PhotoState, Work } from './state';
import { pictureKey } from './strokes/stroke-cache';

/*
 * Worker only. How much of the picture an edge is found again in is only
 * noise (`selection/edging/noise.ts`): read once a picture and kept by its
 * name, a few numbers. Of a photo cropped or turned it is read with nothing
 * cut off (`NoiseJob`), so it is the same whatever is left of it. Whatever
 * is under the edge changed, it is another picture and read anew: numbers
 * kept with the edge would take hair out of a photo whose noise has gone.
 */

/** Pictures it is kept of. */
const KEPT = 32;
const kept = new Map<string, Promise<PhotoNoise>>();

/** The noise of the picture called `name`, read the first time. */
function keptNoise(name: string, read: () => Promise<PhotoNoise>) {
  const known = kept.get(name);
  if (known) return known;
  const noise = read();
  kept.set(name, noise);
  // One that could not be read is read again.
  noise.catch(() => {
    if (kept.get(name) === noise) kept.delete(name);
  });
  if (kept.size > KEPT) {
    const [oldest] = kept.keys();
    kept.delete(oldest);
  }
  return noise;
}

/**
 * The noise of what an edge looks at (`look`, or all that shows): read
 * `from` elsewhere, or by `read`, which has it at hand.
 */
export async function noiseSeen(
  photo: PhotoState,
  {
    from,
    look,
    shown,
  }: { from?: NoiseJob; look: SampledJob; shown: StepJob[] },
  work: Work,
  read: () => Promise<PhotoNoise>,
): Promise<PhotoNoise> {
  const own = pictureKey(photo);
  if (from) {
    const noise = await keptNoise(
      `${own} ${chainsOf(from.under).at(-1)}`,
      async () => {
        const { bitmap: whole } = await pictureOf(photo, from.under, work);
        try {
          return await reading([whole], () => noiseIn(whole));
        } finally {
          whole.close();
        }
      },
    );
    return lessNoise(noise, from.by);
  }
  const alone = look.jobs ? ` ${hashString(stableStringify(look.jobs))}` : '';
  return keptNoise(
    `${own} ${chainsOf(look.under ?? shown).at(-1)}${alone}`,
    read,
  );
}
