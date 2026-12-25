import { reading } from './cache';
import { copyOf } from './frames';
import {
  boardStart,
  chainsOf,
  computePhotoBoard,
  computeWith,
  pixelsAt,
} from './pipeline';
import { previewBelow, previewScale } from './previews';
import type { StepJob } from './protocol';
import { photoSideOf } from './scene';
import { sourceOf } from './sources';
import { type Node, type PhotoState, STALE, type Work } from './state';

/*
 * Worker only. The photo as it would be with other steps than it has (a
 * LUT or a profile looked at before it is put on), without a run: its own
 * steps, results and output stay as they are. Up to the first step that
 * differs, the run's pictures are used; the rest is drawn over them, at the
 * preview's size on a large photo, and kept nowhere. A run that starts
 * meanwhile stops it.
 */

/** How many steps, from the first, are the last run's own; a board counts whole. */
function sameSteps(photo: PhotoState, steps: StepJob[]): number {
  const chains = chainsOf(steps);
  let same = 0;
  while (same < steps.length && photo.chains[same] === chains[same]) same++;
  // A board is drawn from its first step, on what is under it.
  return same < steps.length && steps[same].board
    ? boardStart(steps, same)
    : same;
}

/** The picture `steps` make of the photo: new pixels, the caller's. As large as it is when it is for some other `asked` work, which says whether it is still wanted. */
export async function lookOf(
  photo: PhotoState,
  steps: StepJob[],
  asked?: Work,
): Promise<ImageBitmap> {
  await sourceOf(photo);
  const { revision } = photo;
  const work: Work = asked
    ? { ...asked }
    : {
        live: () => photo.revision === revision && !photo.dropped,
        status: () => {},
      };
  const scale = asked ? 1 : previewScale(photo);
  const same = sameSteps(photo, steps);
  /** The picture under job `index`, of those the run has. */
  const under = (index: number): Promise<Node> =>
    scale < 1
      ? previewBelow(photo, Math.min(index, same), work)
      : pixelsAt(photo, Math.min(index, same) - 1, work);
  const side = photoSideOf(steps);
  if (photo.size && side <= same) {
    work.scene = {
      jobs: steps,
      size: photo.size,
      own: async (use) => {
        const { bitmap } = await under(side);
        return reading([bitmap], () => use(bitmap));
      },
    };
  }
  const start = await under(same);
  let node = start;
  const letGo = (each: Node) => {
    if (each.bitmap !== start.bitmap) each.bitmap.close();
  };
  try {
    for (let i = same; i < steps.length; ) {
      if (!work.live()) throw STALE;
      const job = steps[i];
      let end = i + 1;
      if (job.board) {
        while (end < steps.length && steps[end].board === job.board) end++;
      }
      const input = node;
      const { bitmap, settings } = await reading([input.bitmap], () =>
        job.board
          ? computePhotoBoard(
              input,
              steps.slice(i, end),
              steps,
              work,
              scale,
              under,
            )
          : computeWith(input, job, work, scale),
      );
      node = { bitmap, settings };
      if (bitmap !== input.bitmap) letGo(input);
      i = end;
    }
    if (!work.live()) throw STALE;
  } catch (error) {
    letGo(node);
    throw error;
  }
  return node.bitmap === start.bitmap
    ? reading([start.bitmap], () => copyOf(start.bitmap))
    : node.bitmap;
}
